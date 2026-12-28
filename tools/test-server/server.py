#!/usr/bin/env python3
"""A small Xtream Codes server with a full TV guide, for screenshots and tests of the app (never deployed).

    python3 tools/test-server/server.py [port]        user "demo", password "demo"

Channels, programmes and logos are invented. Live streams go to the public demo server's channel.
"""
import base64
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

DEMO = "https://mk-iptv-demo.mk-uz02.workers.dev"
CATEGORIES = {"1": "News", "2": "Documentary", "3": "Kids", "4": "Faith"}
CHANNELS = [
    ("Quran TV", "4", ["Morning recitation", "Tafsir lesson", "Live from Makkah", "Evening recitation"], 60),
    ("World News 24", "1", ["Headlines", "World report", "Business hour", "The interview", "Weather and sport"], 30),
    ("City News", "1", ["City today", "Traffic and weather", "Your questions", "Local stories"], 45),
    ("Planet HD", "2", ["Oceans", "Deserts at night", "The high mountains", "Rivers of the world"], 60),
    ("Space Channel", "2", ["Earthrise", "Building the station", "Mars from above", "The long view"], 50),
    ("History Now", "2", ["Old trade routes", "Cities of stone", "Maps and their makers"], 90),
    ("Junior TV", "3", ["Cartoon hour", "Make and do", "Animal friends", "Story time"], 25),
    ("Kids Learn", "3", ["Numbers", "First words", "Little science", "Songs"], 20),
    ("No Guide TV", "1", [], 60),
]
CHANNELS += [(f"Regional {n}", "1", ["Morning show", "Regional news", "Cooking at home", "Evening magazine"], 60) for n in range(1, 31)]


def b64(s):
    return base64.b64encode(s.encode()).decode()


def programmes(i, first, last):
    """The channel's programmes between two times, always the same for the same hour."""
    name, _, titles, minutes = CHANNELS[i]
    step, out = minutes * 60, []
    t = first - first % step
    while titles and t < last:
        n = t // step
        title = titles[n % len(titles)]
        out.append({"id": str(n), "title": b64(title), "description": b64(f"{title}, on {name}. An invented programme for testing the guide."),
                    "start_timestamp": str(t), "stop_timestamp": str(t + step)})
        t += step
    return out


def api(q):
    action, now = q.get("action"), int(time.time())
    i = int(q.get("stream_id", "1")) - 1
    if action is None:
        return {"user_info": {"auth": 1, "status": "Active", "username": "demo", "exp_date": None, "max_connections": "1", "active_cons": "0"},
                "server_info": {"timezone": "UTC", "timestamp_now": now}}
    if action == "get_live_categories":
        return [{"category_id": k, "category_name": v, "parent_id": 0} for k, v in CATEGORIES.items()]
    if action == "get_live_streams":
        return [{"num": n + 1, "name": c[0], "stream_id": n + 1, "category_id": c[1], "stream_icon": ""} for n, c in enumerate(CHANNELS)]
    if action == "get_short_epg":
        return {"epg_listings": programmes(i, now, now + 6 * 3600)[: int(q.get("limit", 4))]}
    if action == "get_simple_data_table":
        # Channel 2 answers like a panel without the full table: the app then asks for a long short list.
        return {"epg_listings": [] if i == 1 else programmes(i, now - 86400, now + 3 * 86400)}
    if action == "get_vod_categories":
        return [{"category_id": "10", "category_name": "Space", "parent_id": 0}]
    if action == "get_vod_streams":
        return [{"num": 1, "name": "Test film", "stream_id": 101, "category_id": "10", "container_extension": "mp4", "added": str(now)}]
    return [] if action.startswith("get_series") else {}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/player_api.php":
            body = json.dumps(api({k: v[0] for k, v in parse_qs(url.query).items()})).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif url.path.startswith("/live/"):
            self.redirect(DEMO + "/live/demo/demo/1.m3u8")
        elif url.path.startswith("/movie/"):
            self.redirect(DEMO + "/movie/demo/demo/101.mp4")
        else:
            self.send_error(404)

    def redirect(self, to):
        self.send_response(302)
        self.send_header("Location", to)
        self.send_header("Content-Length", "0")
        self.end_headers()


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8099), Handler).serve_forever()
