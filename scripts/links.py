"""Asks many addresses for their headers at once, to find the pictures that are gone."""
import http.client
import queue
import threading
import urllib.parse


def dead_links(links, at_once=48, tries=3):
    """The addresses that don't work, out of a list from one website."""
    if not links:
        return set()
    host = urllib.parse.urlsplit(links[0]).netloc
    waiting, dead = queue.Queue(), set()
    for link in links:
        waiting.put(link)

    def work():
        connection = None
        while True:
            try:
                link = waiting.get_nowait()
            except queue.Empty:
                return
            for attempt in range(tries):
                try:
                    connection = connection or http.client.HTTPSConnection(host, timeout=15)
                    connection.request('HEAD', urllib.parse.urlsplit(link).path, headers={'User-Agent': 'picture-check'})
                    answer = connection.getresponse()
                    answer.read()
                    if answer.status == 200 and answer.headers.get('Content-Type', '').startswith('image/'):
                        break
                    if answer.status in (403, 404, 410):
                        dead.add(link)
                        break
                    raise OSError(answer.status)
                except (OSError, http.client.HTTPException):
                    connection = None
                    if attempt == tries - 1:
                        dead.add(link)

    threads = [threading.Thread(target=work) for _ in range(at_once)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return dead
