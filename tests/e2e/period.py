"""Browser walk-through of the period plan («الفترة دي هنعمل إيه») against a running local build.

    BASE_URL=http://localhost:3210 APP_PASSWORD=... python tests/e2e/period.py [screenshot_dir]

Run it after run.py (it uses the paper book that script fills) and before lab.py. It changes the monthly
amount while it runs and puts it back at the end.
"""
import os
import sys

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("BASE_URL", "http://localhost:3210")
PASSWORD = os.environ["APP_PASSWORD"]
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None


def shot(page, name):
    if SHOTS:
        page.wait_for_timeout(350)
        page.screenshot(path=os.path.join(SHOTS, f"{name}.png"), full_page=True, animations="disabled")


def main():
    problems = []
    expect.set_options(timeout=15_000)

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="ar-EG")
        page = ctx.new_page()
        page.on("console", lambda m: problems.append(f"console {m.type}: {m.text}")
                if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("pageerror", lambda e: problems.append(f"pageerror: {e}"))

        page.goto(BASE + "/login")
        page.get_by_label("كلمة السر").fill(PASSWORD)
        page.get_by_role("button", name="دخول").click()
        expect(page.get_by_role("heading", name="لوحة المحفظة", level=1)).to_be_visible()

        def view():
            return ctx.request.get(BASE + "/api/period?book=paper").json()

        # --- the API: a fresh proposal for three months, nothing fixed yet
        v = view()
        if v["months"] != 3 or v["active"] is not None or v["due"]:
            problems.append(f"unexpected start state: months={v['months']} active={v['active']} due={v['due']}")
        pr = v["proposal"]
        if len(pr["steps"]) != 3:
            problems.append(f"expected 3 monthly steps, got {len(pr['steps'])}")
        held = sum(r["after"] for r in pr["rows"]) + pr["wallet_after"]
        if abs(held - pr["total_after"]) > 0.01:
            problems.append(f"the rows and the cash do not add up to the total: {held} vs {pr['total_after']}")
        if abs(pr["total_after"] - pr["total_before"] - pr["contributed"]) > 0.01:
            problems.append("the total after is not the total before plus the new money")
        if v["crypto"]["monthly"] != 1000 or v["crypto"]["locked"] is not True:
            problems.append(f"crypto slice: {v['crypto']}")

        # --- the same slice is in the budget's link view, outside every total
        link = ctx.request.get(BASE + "/api/link").json()
        if link["crypto"]["monthly"] != 1000 or link["crypto"]["locked"] is not True:
            problems.append(f"link view crypto slice: {link['crypto']}")

        # --- a wrong length is refused and nothing is stored
        bad = ctx.request.post(BASE + "/api/period", data={"op": "months", "book": "paper", "months": 5})
        if bad.status != 400:
            problems.append(f"a 5-month period answered {bad.status}")

        # --- the screen shows the proposal and the crypto slice apart from it
        page.goto(BASE + "/plan")
        card = page.locator(".card", has_text="هنعمل إيه")
        expect(card).to_contain_text("لسه مفيش فترة متثبّتة")
        expect(card).to_contain_text("شريحة الكريبتو (منفصلة)")
        expect(card).to_contain_text("مش داخل في الأرقام")
        expect(card.locator("table tbody tr").first).to_be_visible()
        shot(page, "40-period-first")

        # --- a longer period: six steps, in the details
        page.get_by_role("tab", name="6 شهور").click()
        expect(card).to_contain_text("6 شهور")
        card.get_by_text("التفصيل شهر بشهر").click()
        expect(card.locator("details li")).to_have_count(6)
        if view()["months"] != 6:
            problems.append("the chosen length was not stored")

        # --- fixing it: the card turns into the running plan
        card.get_by_role("button", name="ثبّت الفترة دي").click()
        expect(page.get_by_role("status")).to_contain_text("اتثبّتت")
        expect(card).to_contain_text("فاضل")
        expect(card).to_contain_text("اتثبّتت يوم")
        expect(card.get_by_role("button", name="احسب فترة جديدة دلوقتي")).to_be_visible()
        v = view()
        if not v["active"] or v["active"]["snapshot"]["months"] != 6 or v["due"]:
            problems.append(f"after confirming: {v['active'] and v['active']['snapshot']['months']} due={v['due']}")
        shot(page, "41-period-fixed")

        # --- a preview does not change anything
        card.get_by_role("button", name="احسب فترة جديدة دلوقتي").click()
        expect(card).to_contain_text("معاينة بس")
        card.get_by_role("button", name="إلغاء المعاينة").click()
        expect(card.get_by_role("button", name="احسب فترة جديدة دلوقتي")).to_be_visible()

        # --- a figure that moved since it was looked at is refused
        stale = ctx.request.post(BASE + "/api/period", data={"op": "confirm", "book": "paper", "months": 6, "total_after": 1})
        if stale.status != 400:
            problems.append(f"a confirmation of figures that were not the current ones answered {stale.status}")

        # --- the monthly amount changes: the new plan comes beside the fixed one, which stays as it was
        put = ctx.request.put(BASE + "/api/settings", data={"monthly_contribution": 2500})
        if not put.ok:
            problems.append(f"settings answered {put.status}")
        page.reload()
        expect(card).to_contain_text("محتاجة قرارك")
        expect(card).to_contain_text("الإضافة الشهرية اتغيّرت")
        expect(card.locator("table")).to_have_count(2)
        expect(card).to_contain_text("مفيش حاجة اتغيّرت لحد ما تثبّته")
        v = view()
        if v["due"] != ["monthly"] or v["active"]["snapshot"]["monthly"] != 2000:
            problems.append(f"before confirming: due={v['due']} fixed monthly={v['active']['snapshot']['monthly']}")
        overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        if overflow > 1:
            problems.append(f"the plan scrolls sideways on a phone by {overflow}px")
        shot(page, "42-period-due")

        # --- confirming it makes it the running plan
        card.get_by_role("button", name="ثبّت التوزيع الجديد").click()
        expect(page.get_by_role("status")).to_contain_text("اتثبّتت")
        expect(card.get_by_text("محتاجة قرارك")).to_have_count(0)
        expect(card).to_contain_text("اتثبّتت يوم")
        v = view()
        if v["due"] or v["active"]["snapshot"]["monthly"] != 2500:
            problems.append(f"after the second confirmation: due={v['due']} monthly={v['active']['snapshot']['monthly']}")
        shot(page, "43-period-renewed")

        # --- put the monthly amount back
        ctx.request.put(BASE + "/api/settings", data={"monthly_contribution": 2000})

        browser.close()

    if problems:
        print("\n".join(problems))
        sys.exit(1)
    print("period e2e ok")


if __name__ == "__main__":
    main()
