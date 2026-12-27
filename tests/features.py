"""Run with python tests/features.py (requires Playwright and Chromium)."""

from pathlib import Path

from playwright.sync_api import expect, sync_playwright


GAME = (Path(__file__).resolve().parents[1] / "index.html").as_uri()


def square(page, name):
    return page.locator(f'#board [data-square="{name}"]')


def start(page, pieces):
    page.evaluate("""board => {
        RandomfishChess.initial = () => ({
            board, turn: "w", castling: "", ep: null, halfmove: 0, history: []
        });
    }""", pieces)
    page.locator("#menu-button").click()
    page.locator("#new-game").click()
    page.locator("#play-white").click()


def promotion(page, flipped):
    start(page, {"h1": "wK", "h8": "bK", "c7": "wP", "g7": "bP"})
    if flipped:
        page.locator("#flip").click()
    pawn, target = square(page, "c7"), square(page, "c8")
    pawn.drag_to(target)
    dialog = page.locator("#promotion-dialog")
    expect(dialog).to_be_visible()
    expect(dialog.locator("#promotions button")).to_have_count(4)
    # The queen sits over the destination. Each other choice is one rank inward.
    for row, kind in enumerate("QNRB"):
        button = dialog.locator(f'#promotions button:has(img[src$="w{kind}.svg"])')
        expect(button).to_be_visible()
        option = button.bounding_box()
        cell = square(page, f"c{8 - row}").bounding_box()
        for axis, size in [("x", "width"), ("y", "height")]:
            assert abs(option[axis] + option[size] / 2 - cell[axis] - cell[size] / 2) < 3
    page.keyboard.press("Escape")
    expect(dialog).to_be_hidden()
    expect(pawn.locator('img[src$="wP.svg"]')).to_be_visible()
    expect(page.locator("#history button")).to_have_count(0)
    pawn.drag_to(target)
    dialog.locator('#promotions button:has(img[src$="wN.svg"])').click()
    expect(dialog).to_be_hidden()
    expect(target.locator('img[src$="wN.svg"]')).to_be_visible()


def trade(page):
    start(page, {"h1": "wK", "h8": "bK", "e4": "wP", "f2": "wP", "c6": "bP", "d5": "bP"})
    # After exd5, pick the c6 pawn and its second destination, d5.
    page.evaluate("() => { const rolls = [0, .99]; Math.random = () => rolls.shift() ?? 0; }")
    square(page, "e4").click()
    square(page, "d5").click()
    page.locator('#history button[data-ply="2"]').wait_for()
    ours, theirs = page.locator("#human-material"), page.locator("#bot-material")

    def equal_trade():
        for bar, piece in [(ours, "bP"), (theirs, "wP")]:
            expect(bar.locator("img")).to_have_count(1)
            expect(bar.locator(f'img[src$="{piece}.svg"]')).to_be_visible()
            expect(bar).to_have_text("")

    equal_trade()
    page.locator("#previous").click()
    expect(ours.locator("span")).to_have_text("+1")
    expect(ours.locator("img")).to_have_count(1)
    expect(theirs.locator("img")).to_have_count(0)
    page.locator("#last").click()
    equal_trade()
    page.locator("#takeback").click()
    expect(page.locator(".material img")).to_have_count(0)
    expect(page.locator("#history button")).to_have_count(0)


def annotations(page):
    shapes = page.locator("#annotations .cg-shapes")
    pawn, target = square(page, "e2"), square(page, "e4")
    for count in (1, 0):
        target.click(button="right")
        expect(shapes.locator("circle")).to_have_count(count)
        pawn.hover()
        page.mouse.down(button="right")
        target.hover()
        page.mouse.up(button="right")
        expect(shapes.locator("line")).to_have_count(count)
    target.click(button="right")
    pawn.click()
    expect(shapes.locator("circle")).to_have_count(0)
    pawn.click()
    mode = page.locator("#draw-mode")
    mode.click()
    pawn.drag_to(target)
    expect(shapes.locator("line")).to_have_count(1)
    target.tap()
    expect(shapes.locator("circle")).to_have_count(1)
    square(page, "d4").click()
    expect(shapes.locator("line, circle")).to_have_count(0)
    expect(mode).to_have_attribute("aria-pressed", "true")
    pawn.drag_to(target)
    target.click(button="right")
    expect(shapes.locator("line")).to_have_count(1)
    expect(shapes.locator("circle")).to_have_count(1)
    pawn.click()
    expect(shapes.locator("line, circle")).to_have_count(0)
    expect(page.locator("#board .selected")).to_have_count(0)
    expect(page.locator("#history button")).to_have_count(0)
    pawn.drag_to(target)
    target.click(modifiers=["Shift"])
    expect(shapes.locator("line")).to_have_count(1)
    expect(shapes.locator("circle")).to_have_count(1)
    mode.click()
    pawn.click()
    expect(shapes.locator("line, circle")).to_have_count(0)
    expect(page.locator("#board .selected")).to_have_count(1)


def annotation_history(page):
    pawn, target = square(page, "e2"), square(page, "e4")
    shapes = page.locator("#annotations .cg-shapes")
    first = page.locator('#history button[data-ply="1"]')
    reply = page.locator('#history button[data-ply="2"]')
    pawn.drag_to(target)
    reply.wait_for()

    first.click()
    target.click(button="right")
    pawn.hover()
    page.mouse.down(button="right")
    target.hover()
    page.mouse.up(button="right")
    expect(shapes.locator("circle")).to_have_count(1)
    expect(shapes.locator("line")).to_have_count(1)

    reply.click()
    expect(shapes.locator("line, circle")).to_have_count(0)
    square(page, "d5").click(button="right")
    page.locator("#first").click()
    expect(shapes.locator("line, circle")).to_have_count(0)
    page.locator("#next").click()
    expect(shapes.locator("line")).to_have_count(1)
    expect(shapes.locator("circle")).to_have_count(1)

    target.click()
    expect(shapes.locator("line, circle")).to_have_count(0)
    reply.click()
    expect(shapes.locator("circle")).to_have_count(1)
    expect(shapes.locator("line")).to_have_count(0)
    first.click()
    expect(shapes.locator("line, circle")).to_have_count(0)


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(has_touch=True, reduced_motion="reduce")
        page.set_default_timeout(4000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(GAME)
        annotations(page)
        annotation_history(page)
        trade(page)
        promotion(page, flipped=False)
        promotion(page, flipped=True)
        assert not errors, errors
        browser.close()
        print("Passed drawing, captures, history, undo and promotion in both orientations")
