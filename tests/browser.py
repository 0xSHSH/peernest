"""Smoke test against a running server using isolated Chromium sessions."""

import os
from pathlib import Path

from playwright.sync_api import sync_playwright

url = os.getenv("BASE_URL", "http://127.0.0.1:8787/")
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv("CHROME"),
        headless=True,
        args=["--disable-features=WebRtcHideLocalIpsWithMdns"],
    )
    sender = browser.new_context(viewport={"width": 1366, "height": 900}).new_page()
    receiver = browser.new_context(viewport={"width": 390, "height": 844}).new_page()
    errors = []
    for page in (sender, receiver):
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(35000)
        page.goto(url)
        page.evaluate("document.fonts.ready")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    def shot(page, name):
        if os.getenv("SCREENSHOTS"):
            page.screenshot(path=f"docs/{name}.png", full_page=True)

    shot(sender, "home")
    receiver.get_by_text("Receive", exact=True).click()

    def enter(code):
        receiver.locator("form input").fill(code)
        receiver.locator("form button").click()

    def send(payload):
        sender.locator("input[type=file]").set_input_files(
            {
                "name": "Demo résumé.bin",
                "mimeType": "application/octet-stream",
                "buffer": payload,
            }
        )
        return sender.locator("output").inner_text()

    for payload in (bytes(range(256)) * 12000, b""):
        code = send(payload)
        if payload:
            shot(sender, "code")
        enter(code)
        receiver.get_by_text("Your file is ready").wait_for()
        sender.get_by_text("File received by the other device").wait_for()
        if payload:
            shot(receiver, "receive")
        with receiver.expect_download() as dl:
            receiver.get_by_role("button", name="Save file", exact=True).click()
        assert dl.value.suggested_filename == "Demo résumé.bin"
        assert Path(dl.value.path()).read_bytes() == payload
        print(len(payload), "bytes matched", flush=True)
        sender.get_by_text("Start over").click()
        receiver.get_by_text("Start over").click()
        enter(code)
        receiver.locator(".error").wait_for()
        receiver.get_by_text("Try again").click()
    unused = send(b"cancelled")
    sender.get_by_text("Cancel").click()
    sender.wait_for_timeout(300)
    enter(unused)
    receiver.locator(".error").wait_for()
    assert not errors, errors
    print("Browser checks passed")
    browser.close()
