"""Run with python tests/play.py (requires Playwright and Chromium)."""

from pathlib import Path

from playwright.sync_api import expect, sync_playwright


GAME = (Path(__file__).resolve().parents[1] / "index.html").as_uri()


def play(browser, width, height, mobile=False):
    page = browser.new_page(
        viewport={"width": width, "height": height},
        has_touch=mobile,
        is_mobile=mobile,
        reduced_motion="reduce",
    )
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("requestfailed", lambda request: errors.append(request.url))
    # Pick the first available piece and destination. After e4 this is
    # a7-a6 in legal mode, and a7xa1 through the white pawn in free mode.
    page.add_init_script(r"""
        Math.random = () => 0;
        window.sounds = [];
        window.playAttempts = 0;
        // Audio() can play off-document, so listen directly on the media element.
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
            window.playAttempts++;
            this.addEventListener('playing', () => {
                const path = decodeURI(this.currentSrc);
                const match = path.match(/\/lichess stuff\/standard\/(Move|Capture)\.(mp3|ogg)$/);
                if (match) window.sounds.push(match[1]);
            }, { once: true });
            return play.call(this);
        };
    """)
    page.goto(GAME)

    def square(name):
        return page.locator(f'#board button[data-square="{name}"]')

    def piece(name, code):
        expect(square(name).locator(f'img.piece[src$="{code}.svg"]')).to_be_visible()

    def press(element):
        if mobile:
            element.tap()
        else:
            element.click()

    def check_layout():
        page.wait_for_function("() => [...document.images].every(img => img.complete && img.naturalWidth)")
        box = page.locator("#board").bounding_box()
        assert abs(box["height"] - box["width"]) < 1, box
        assert box["x"] >= -1 and box["x"] + box["width"] <= width + 1, box
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    pieces = page.locator("#board img.piece")
    plies = page.locator("#history button[data-ply]")
    reply = page.locator('#history button[data-ply="2"]')
    toggle = page.locator("#illegal")
    expect(toggle).not_to_be_checked()
    expect(pieces).to_have_count(32)
    piece("a1", "wR")
    piece("e8", "bK")
    check_layout()

    press(square("e2"))
    expect(page.locator('#board .selected[data-square="e2"]')).to_be_visible()
    expect(page.locator('#board .target[data-square="e4"]')).to_be_visible()
    press(square("e4"))
    reply.wait_for()
    piece("e4", "wP")
    piece("a6", "bP")
    page.wait_for_function("() => sounds.join() === 'Move,Move'")

    page.locator("#first").click()
    piece("e2", "wP")
    page.locator("#next").click()
    piece("e4", "wP")
    piece("a7", "bP")
    page.locator("#last").click()
    piece("a6", "bP")
    page.locator("#previous").click()
    piece("a7", "bP")
    reply.click()
    piece("a6", "bP")
    page.locator("#flip").click()
    assert square("a1").bounding_box()["x"] > square("h1").bounding_box()["x"]
    page.locator("#flip").click()
    page.locator("#takeback").click()
    expect(plies).to_have_count(0)
    piece("e2", "wP")
    piece("a7", "bP")

    press(toggle)
    expect(toggle).to_be_checked()
    page.evaluate("sounds.length = 0")
    press(square("e2"))
    press(square("e5"))
    expect(plies).to_have_count(0)
    piece("e2", "wP")
    if mobile:
        if not square("e2").evaluate("el => el.classList.contains('selected')"):
            press(square("e2"))
        press(square("e4"))
    else:
        square("e2").drag_to(square("e4"))
    reply.wait_for()
    piece("e4", "wP")
    piece("a1", "bP")
    page.wait_for_function("() => sounds.join() === 'Move,Capture'")
    expect(pieces).to_have_count(31)
    check_layout()

    press(toggle)
    expect(toggle).not_to_be_checked()
    sound = page.locator("#menu #sound")
    page.locator("#menu-button").click()
    expect(sound).to_have_attribute("aria-pressed", "true")
    press(sound)
    expect(sound).to_have_attribute("aria-pressed", "false")
    page.keyboard.press("Escape")
    page.evaluate("playAttempts = 0")
    press(square("e4"))
    press(square("e5"))
    page.locator('#history button[data-ply="4"]').wait_for()
    piece("e5", "wP")
    piece("b6", "bP")
    assert page.evaluate("playAttempts") == 0, "Muted turn requested audio"

    page.locator("#menu-button").click()
    press(sound)
    expect(sound).to_have_attribute("aria-pressed", "true")
    if page.locator("#menu").is_hidden():
        page.locator("#menu-button").click()
    page.locator("#menu #new-game").click()
    page.locator("#play-white").click()
    expect(plies).to_have_count(0)
    expect(pieces).to_have_count(32)
    piece("a1", "wR")
    piece("e2", "wP")
    check_layout()
    assert not errors, errors
    page.close()
    print(f"Passed {width}x{height}")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch()
        play(chromium, 1783, 738)
        play(chromium, 390, 844, mobile=True)
        chromium.close()
