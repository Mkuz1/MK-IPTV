"""TestFlight: show groups and recent builds, or add builds to every group.

Usage: testflight.py status
       testflight.py add <build> [<build> ...]     (e.g. add 213 214 215)
External groups also get the build submitted to Beta App Review; internal groups see it right away.
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from ascapi import api

BUNDLE = os.environ.get("BUNDLE_ID", "com.mkuz.mkiptv")
WHAT_TO_TEST = os.environ.get("WHATS_NEW", "").strip() or "Bug fixes and improvements."

st, apps = api("GET", f"/v1/apps?filter[bundleId]={BUNDLE}")
app = apps["data"][0]["id"]

st, g = api("GET", f"/v1/apps/{app}/betaGroups?limit=50")
groups = g.get("data", [])
for x in groups:
    a = x["attributes"]
    print(f"Group: {a['name']}  internal={a.get('isInternalGroup')}  autoDistribute={a.get('hasAccessToAllBuilds')}  id={x['id']}")


def builds(limit=12):
    st, b = api("GET", f"/v1/builds?filter[app]={app}&sort=-uploadedDate&limit={limit}"
                       "&include=preReleaseVersion,buildBetaDetail&fields[preReleaseVersions]=version,platform")
    inc = {(i["type"], i["id"]): i["attributes"] for i in b.get("included", [])}
    out = []
    for x in b.get("data", []):
        pr = inc.get(("preReleaseVersions", x["relationships"]["preReleaseVersion"]["data"]["id"]), {})
        bd = x["relationships"].get("buildBetaDetail", {}).get("data")
        det = inc.get(("buildBetaDetails", bd["id"]), {}) if bd else {}
        out.append((x, pr, det))
    return out


if sys.argv[1] == "invite":
    # Adds the address to every internal group (it must be an App Store Connect team member) and (re)sends the invitation.
    email = sys.argv[2].strip().lower()
    st, t = api("GET", f"/v1/betaTesters?filter[email]={email}&filter[apps]={app}&include=betaGroups")
    testers = t.get("data", [])
    internal = [g for g in groups if g["attributes"].get("isInternalGroup")]
    if not testers:
        st, r = api("POST", "/v1/betaTesters", {"data": {"type": "betaTesters", "attributes": {"email": email},
            "relationships": {"betaGroups": {"data": [{"type": "betaGroups", "id": g["id"]} for g in internal]}}}})
        print(f"Tester created in {', '.join(g['attributes']['name'] for g in internal)}: {st} {'' if st < 300 else str(r)[:400]}")
        testers = [r["data"]] if st < 300 else []
    else:
        for g in internal:
            st, r = api("POST", f"/v1/betaGroups/{g['id']}/relationships/betaTesters", {"data": [{"type": "betaTesters", "id": testers[0]["id"]}]})
            print(f"In group {g['attributes']['name']}: {st if st >= 300 else 'yes'} {'' if st < 300 else str(r)[:300]}")
    for tt in testers:
        print(f"Tester state: {tt['attributes'].get('state')} ({tt['attributes'].get('inviteType')})")
        st, r = api("POST", "/v1/betaTesterInvitations", {"data": {"type": "betaTesterInvitations",
            "relationships": {"app": {"data": {"type": "apps", "id": app}}, "betaTester": {"data": {"type": "betaTesters", "id": tt["id"]}}}}})
        print(f"Invitation email: {'sent' if st < 300 else 'not sent ' + str(st) + ' ' + str(r)[:400]}")
    sys.exit(0)

if sys.argv[1] == "status":
    for grp in groups:
        st, t = api("GET", f"/v1/betaGroups/{grp['id']}/betaTesters?limit=50&fields[betaTesters]=state,inviteType,email")
        for tt in t.get("data", []):
            a = tt["attributes"]
            em = a.get("email") or ""
            masked = (em[:2] + "***@" + em.split("@")[-1]) if "@" in em else "?"
            print(f"Tester in {grp['attributes']['name']}: {masked} state={a.get('state')} invite={a.get('inviteType')}")
    st, subs = api("GET", f"/v1/betaAppReviewSubmissions?filter[build]=" + ",".join(x["id"] for x, _, _ in builds(4)) + "&include=build")
    inc = {i["id"]: i["attributes"].get("version") for i in subs.get("included", [])}
    for sb in subs.get("data", []):
        print(f"Beta review: build {inc.get(sb['relationships']['build']['data']['id'])} {sb['attributes'].get('betaReviewState')} submitted {sb['attributes'].get('submittedDate')}")
    for x, pr, det in builds():
        a = x["attributes"]
        print(f"Build {pr.get('platform','?'):<7} {pr.get('version','?'):<6} ({a['version']}) {a['processingState']:<10} "
              f"expired={a.get('expired')} internal={det.get('internalBuildState')} external={det.get('externalBuildState')}")
    sys.exit(0)

wanted = set(sys.argv[2:])
for x, pr, det in builds(30):
    num = x["attributes"]["version"]
    if num not in wanted:
        continue
    wanted.discard(num)
    bid = x["id"]
    label = f"{pr.get('platform')} {pr.get('version')} ({num})"
    # Export compliance (the Info.plist already says no non-exempt encryption).
    if x["attributes"].get("usesNonExemptEncryption") is None:
        api("PATCH", f"/v1/builds/{bid}", {"data": {"type": "builds", "id": bid, "attributes": {"usesNonExemptEncryption": False}}})
    # "What to Test" text.
    st, locs = api("GET", f"/v1/builds/{bid}/betaBuildLocalizations")
    if locs.get("data"):
        for l in locs["data"]:
            api("PATCH", f"/v1/betaBuildLocalizations/{l['id']}", {"data": {"type": "betaBuildLocalizations", "id": l["id"], "attributes": {"whatsNew": WHAT_TO_TEST}}})
    else:
        api("POST", "/v1/betaBuildLocalizations", {"data": {"type": "betaBuildLocalizations", "attributes": {"locale": "en-US", "whatsNew": WHAT_TO_TEST},
            "relationships": {"build": {"data": {"type": "builds", "id": bid}}}}})
    external = False
    for grp in groups:
        if grp["attributes"].get("isInternalGroup") and grp["attributes"].get("hasAccessToAllBuilds"):
            print(f"{label} -> group {grp['attributes']['name']}: gets every build automatically")
            continue
        st, r = api("POST", f"/v1/betaGroups/{grp['id']}/relationships/builds", {"data": [{"type": "builds", "id": bid}]})
        print(f"{label} -> group {grp['attributes']['name']}: {'added' if st < 300 else 'not added ' + str(st) + ' ' + str(r)[:300]}")
        external = external or not grp["attributes"].get("isInternalGroup")
    if external:
        st, r = api("POST", "/v1/betaAppReviewSubmissions", {"data": {"type": "betaAppReviewSubmissions",
            "relationships": {"build": {"data": {"type": "builds", "id": bid}}}}})
        print(f"{label} beta review: {'submitted' if st < 300 else 'not submitted ' + str(st) + ' ' + str(r)[:300]}")
if wanted:
    print("Not found:", ", ".join(sorted(wanted)))
