"""Browser walk-through of the budget against a running local build.

    BASE_URL=http://localhost:3210 APP_PASSWORD=... python tests/e2e/budget.py [screenshot_dir]

Run it after tests/e2e/run.py, on the same database: it expects no budget yet and an empty real book.
All names and amounts here are made up for the test.
"""
import datetime as dt
import os
import re
import sys
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("BASE_URL", "http://localhost:3210")
PASSWORD = os.environ["APP_PASSWORD"]
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None


def shot(page, name, full=True):
    if SHOTS:
        page.wait_for_timeout(350)
        page.screenshot(path=os.path.join(SHOTS, f"{name}.png"), full_page=full, animations="disabled")


def cairo_today():
    # the server dates entries by the day in Cairo
    return dt.datetime.now(ZoneInfo("Africa/Cairo")).date()


def main():
    problems = []
    expect.set_options(timeout=15_000)
    today = cairo_today()
    # A payday that makes yesterday-or-earlier fall in a cycle that has already ended.
    payday = min(today.day, 28)
    start = today.replace(day=payday)
    last_month = (start - dt.timedelta(days=1)).isoformat()  # last day of the previous cycle

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ar-EG")
        page = ctx.new_page()
        page.on("console", lambda m: problems.append(f"console {m.type}: {m.text}")
                if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("pageerror", lambda e: problems.append(f"pageerror: {e}"))
        status = page.get_by_role("status")

        page.goto(BASE + "/login")
        page.get_by_label("كلمة السر").fill(PASSWORD)
        page.get_by_role("button", name="دخول").click()
        expect(page.get_by_role("heading", name="لوحة المحفظة", level=1)).to_be_visible()

        # --- nothing is set up yet
        # the switch at the top moves between the two interfaces; each has its own menu and top bar
        expect(page.get_by_label("الدفتر")).to_be_visible()
        expect(page.get_by_role("link", name="مصروف جديد")).to_have_count(0)
        page.get_by_role("link", name="الدخل والمصاريف", exact=True).click()
        expect(page).to_have_url(re.compile(r"/budget$"))
        expect(page.get_by_label("الدفتر")).to_have_count(0)
        expect(page.get_by_role("link", name="خطة الشراء")).to_have_count(0)
        expect(page.get_by_text("الميزانية لسه ماتجهزتش")).to_be_visible()
        shot(page, "b01-not-ready")
        page.get_by_role("link", name="ابدأ الإعداد").click()
        expect(page.get_by_role("heading", name="إعداد الميزانية", level=1)).to_be_visible()

        # --- setup: payday, two places, four categories
        page.get_by_label(re.compile("يوم في الشهر")).fill(str(payday))
        page.get_by_role("button", name="احفظ", exact=True).click()
        expect(status).to_contain_text(f"يوم {payday}")

        add_account = page.locator("form.budget-add").nth(0)
        for name, kind in (("بنك تجريبي", "bank"), ("كاش", "cash")):
            add_account.get_by_label("اسم حساب جديد").fill(name)
            add_account.get_by_label("النوع").select_option(kind)
            add_account.get_by_role("button", name="أضف").click()
            expect(status).to_contain_text(name)

        add_category = page.locator("form.budget-add").nth(1)
        for name, amount, kind in (("أكل", "3000", "spend"), ("مواصلات", "1000", "spend"), ("عوارض", "400", "buffer"), ("استثمار", "1600", "invest")):
            add_category.get_by_label("اسم فئة جديدة").fill(name)
            add_category.get_by_label("المبلغ من كل مرتب").fill(amount)
            add_category.get_by_label("النوع").select_option(kind)
            add_category.get_by_role("button", name="أضف").click()
            expect(status).to_contain_text(name)
        expect(page.get_by_text("مجموع المبالغ")).to_contain_text("6,000")
        # a second investment category is refused
        expect(add_category.get_by_label("النوع").locator("option[value=invest]")).to_be_disabled()
        shot(page, "b02-setup")

        # --- last month's salary: split by the fixed amounts, 500 left to distribute by hand
        page.get_by_role("link", name="دخل وتوزيع").click()
        expect(page.get_by_role("heading", name="دخل وتوزيع", level=1)).to_be_visible()
        page.get_by_role("tab", name="المرتب").click()
        page.get_by_label("المبلغ بالجنيه").fill("6500")
        page.locator("form.form-grid select").first.select_option(label="بنك تجريبي")
        page.get_by_label("التاريخ").fill(last_month)
        expect(page.locator(".stmt__row--total")).to_contain_text("500.00")
        shot(page, "b03-income")
        page.get_by_role("button", name="سجّل المرتب").click()
        expect(status).to_contain_text("4 فئة")
        page.get_by_label("مبلغ أكل").fill("600")
        expect(page.get_by_text("المجموع أكبر من المبلغ المستني")).to_be_visible()
        page.get_by_label("مبلغ أكل").fill("")
        page.locator(".list__row", has_text="أكل").get_by_role("button", name="الباقي كله").click()
        expect(page.get_by_label("مبلغ أكل")).to_have_value("500")
        page.get_by_role("button", name="وزّع", exact=True).click()
        expect(status).to_contain_text("اتوزّع 500")
        expect(page.get_by_text("مفيش مبلغ مستني توزيع")).to_be_visible()

        # --- spending, still dated last month
        page.get_by_role("link", name="مصروف جديد").first.click()
        expect(page.get_by_role("heading", name="مصروف جديد", level=1)).to_be_visible()
        page.get_by_label("التاريخ").fill(last_month)
        amount = page.get_by_label("المبلغ بالجنيه")

        amount.fill("200")
        page.get_by_role("group", name="الفئة").get_by_role("button", name=re.compile("أكل")).click()
        page.get_by_role("group", name="اتدفع من").get_by_role("button", name="بنك تجريبي").click()
        page.get_by_role("button", name="سجّل المصروف").click()
        expect(status).to_contain_text("3,300")

        # 1,300 against 1,000: the missing 300 is lent by the food money
        amount.fill("1300")
        page.get_by_role("group", name="الفئة").get_by_role("button", name=re.compile("مواصلات")).click()
        expect(page.get_by_role("note")).to_contain_text("ناقص")
        lender = page.get_by_label("الناقص يتغطى من")
        lender.select_option(lender.locator("option", has_text="سلفة من أكل").get_attribute("value"))
        page.get_by_role("switch", name="مصروف عارض").click()
        page.get_by_label("ملاحظة").fill("تصليح")
        shot(page, "b04-spend-short")
        page.get_by_role("button", name="سجّل المصروف").click()
        expect(status).to_contain_text("استلفت 300")

        # 50 more with nothing left and no loan: asked first, then stored as a negative balance
        amount.fill("50")
        page.get_by_role("group", name="الفئة").get_by_role("button", name=re.compile("مواصلات")).click()
        page.get_by_role("button", name="سجّل المصروف").click()
        expect(page.get_by_role("alertdialog")).to_contain_text("بالسالب")
        page.get_by_role("button", name="الرقم صح، احفظ").click()
        expect(status).to_contain_text("-50")

        # --- overview: balances, the open loan, a cash withdrawal and a reconciliation
        page.get_by_role("link", name="نظرة عامة").click()
        expect(page.get_by_role("heading", name="ميزانية الشهر", level=1)).to_be_visible()
        expect(page.get_by_text("خلص ومستني إقفال")).to_be_visible()
        expect(page.locator(".stat-card").nth(3)).to_contain_text("4,950")
        expect(page.get_by_text("سلف بين الفئات")).to_be_visible()

        page.get_by_role("button", name="نقل", exact=True).click()
        move = page.locator("form.form-grid")
        move.locator("select").nth(0).select_option(label="بنك تجريبي")
        move.locator("select").nth(1).select_option(label="كاش")
        move.get_by_label("المبلغ بالجنيه").fill("1000")
        page.get_by_role("button", name="انقل").click()
        expect(status).to_contain_text("اتنقل 1,000")

        page.get_by_role("button", name="مطابقة").click()
        match = page.locator("form.form-grid")
        match.locator("select").nth(0).select_option(label="كاش")
        match.get_by_label("الرصيد الفعلي دلوقتي").fill("950")
        match.locator("select").nth(1).select_option(label="أكل")
        match.get_by_role("button", name="طابق", exact=True).click()
        expect(status).to_contain_text("ناقص 50")
        expect(page.locator(".stat-card").nth(3)).to_contain_text("4,900")
        shot(page, "b05-overview")

        # --- close last month. The 500 was distributed today, so it belongs to the new month:
        # 2,500 left in food, 50 covers the overspending, the loan stays open, 2,450 to invest
        page.get_by_role("link", name="التقارير والإقفال").first.click()
        expect(page.get_by_role("heading", name="التقارير والإقفال", level=1)).to_be_visible()
        grand = page.locator(".stmt__row--grand")
        expect(grand).to_contain_text("2,450.00")
        expect(page.get_by_text("سلف هتفضل مفتوحة")).to_contain_text("300.00")
        shot(page, "b06-close-before")
        page.get_by_role("button", name="اقفل الشهر").click()
        expect(status).to_contain_text("اتقفل الشهر")
        expect(page.get_by_text("مفيش شهر مستني إقفال")).to_be_visible()
        ready = page.locator(".card", has_text="جاهز للاستثمار")
        expect(ready).to_contain_text("4,050.00")

        # the closed month's report
        page.get_by_label("الشهر", exact=True).select_option(index=1)
        expect(page.locator("tr.row--total")).to_contain_text("1,550")
        expect(page.locator(".card", has_text="العوارض والسلف")).to_contain_text("تصليح")
        shot(page, "b07-report")
        page.get_by_label("الشهر", exact=True).select_option(index=0)

        # --- the portfolio side shows what the budget has ready, with a way to send it
        page.get_by_role("link", name="الاستثمار", exact=True).click()
        expect(page.get_by_role("heading", name="لوحة المحفظة", level=1)).to_be_visible()
        ready_card = page.locator(".card", has_text="جاهز للاستثمار من الميزانية")
        expect(ready_card).to_contain_text("4,050")
        shot(page, "b07b-dashboard-ready")
        ready_card.get_by_role("link", name="حوّل للمحفظة").click()
        expect(page).to_have_url(re.compile(r"/budget/close$"))
        ready = page.locator(".card", has_text="جاهز للاستثمار")

        # --- hand it to the portfolio: a deposit appears in the real book and the plan opens on it
        ready.locator("select").select_option(label="بنك تجريبي")
        ready.get_by_role("button", name="حوّل للمحفظة").click()
        expect(page).to_have_url(re.compile(r"/plan$"))
        expect(page.get_by_role("heading", name="خطة الشراء", level=1)).to_be_visible()
        expect(page.get_by_label("الدفتر")).to_have_value("real")
        expect(status).to_contain_text("إيداع في المحفظة")
        from_budget = page.locator(".card", has_text="المخطط مقابل اللي اتحوّل")
        expect(from_budget).to_contain_text("4,050")
        expect(from_budget).to_contain_text("+2,050")
        expect(page.get_by_text("اتحوّل أكتر من المخطط بـ 2,050")).to_be_visible()
        shot(page, "b08a-plan-from-budget")
        # the plan's report link goes back to the budget cycle that sent the money
        from_budget.get_by_role("link", name="تقرير الدورة").click()
        expect(page).to_have_url(re.compile(r"/budget/close\?cycle=\d{4}-\d{2}-\d{2}$"))
        expect(page.locator(".card", has_text="جاهز للاستثمار")).to_contain_text("0.00")
        shot(page, "b08-invested")

        # the budget side shows the portfolio's value and the last transfer
        page.get_by_role("link", name="نظرة عامة").click()
        glance = page.locator(".card", has_text="المحفظة الاستثمارية")
        expect(glance).to_contain_text("4,050")
        expect(glance).to_contain_text("كاش مستني")
        expect(glance).to_contain_text("آخر تحويل من الميزانية")
        expect(glance).to_contain_text("الربط متطابق")
        # the money moved from the accounts to the portfolio: the total of both is what it was before
        networth = page.locator(".card", has_text="صافي الثروة")
        expect(networth).to_contain_text("4,900")
        expect(networth).to_contain_text("في المحفظة")
        shot(page, "b08b-overview-glance")

        page.get_by_role("link", name="الاستثمار", exact=True).click()
        expect(page.get_by_role("heading", name="لوحة المحفظة", level=1)).to_be_visible()
        page.get_by_label("الدفتر").select_option("real")
        page.get_by_role("link", name="العمليات").first.click()
        expect(page.locator("table tbody tr")).to_have_count(1)
        expect(page.locator("table tbody tr")).to_contain_text("4,050.00")
        expect(page.locator("table tbody tr")).to_contain_text("من الميزانية")
        # and it links back to the budget report of the cycle it came from
        expect(page.locator("table tbody tr").get_by_role("link", name=re.compile("تقرير دورة"))).to_be_visible()
        # the deposit belongs to the budget: it cannot be removed from here
        page.get_by_role("button", name="حذف العملية").click()
        page.get_by_role("button", name="تأكيد الحذف").click()
        expect(status).to_contain_text("مرتبطة بحركة في الميزانية")
        expect(page.locator("table tbody tr")).to_have_count(1)
        # a plain withdrawal here says where to record one that goes to the budget
        page.get_by_role("tab", name="سحب").click()
        expect(page.get_by_text("سجّله من دخل وتوزيع ← من المحفظة", exact=False)).to_be_visible()

        # --- the way back: cash taken out of the portfolio lands in a budget account, in both books at once
        page.goto(BASE + "/budget")
        glance = page.locator(".card", has_text="المحفظة الاستثمارية")
        glance.get_by_role("link", name="اسحب للميزانية").click()
        expect(page).to_have_url(re.compile(r"/budget/income\?source=portfolio$"))
        form = page.locator(".card", has_text="تسجيل دخل")
        expect(form).to_contain_text("الكاش المتاح في المحفظة دلوقتي")
        expect(form).to_contain_text("4,050")
        form.get_by_label("اتحوّل على").select_option(label="بنك تجريبي")
        # more than the cash there is: refused on the screen, with the way out
        form.get_by_label("المبلغ بالجنيه").fill("99999")
        expect(form).to_contain_text("بيع الأصل الأول")
        expect(form.get_by_role("button", name="اسحب للميزانية")).to_be_disabled()
        # the warning is announced, and the field says it is the one at fault
        expect(form.get_by_role("alert")).to_contain_text("بيع الأصل الأول")
        expect(form.get_by_label("المبلغ بالجنيه")).to_have_attribute("aria-invalid", "true")
        shot(page, "b08c-withdraw-form")
        form.get_by_label("المبلغ بالجنيه").fill("500")
        form.get_by_role("button", name="اسحب للميزانية").click()
        expect(status).to_contain_text("اتسحب 500 جنيه من المحفظة")
        page.goto(BASE + "/budget")
        expect(page.locator(".budget-entry", has_text="سحب من المحفظة")).to_have_count(1)
        glance = page.locator(".card", has_text="المحفظة الاستثمارية")
        expect(glance).to_contain_text("3,550")
        expect(glance).to_contain_text("آخر سحب للميزانية")

        # when the cash there is cannot be loaded, the form says so and offers a retry instead of a dead button
        page.route("**/api/link", lambda route: route.fulfill(status=500, content_type="application/json", body='{"error":"تعذر تحميل ملخص الميزانية."}'))
        page.goto(BASE + "/budget/income?source=portfolio")
        form = page.locator(".card", has_text="تسجيل دخل")
        expect(form.get_by_role("alert")).to_contain_text("تعذر تحميل ملخص الميزانية")
        expect(form.get_by_role("button", name="اسحب للميزانية")).to_be_disabled()
        page.unroute("**/api/link")
        form.get_by_role("button", name="حاول تاني").click()
        expect(form).to_contain_text("الكاش المتاح في المحفظة دلوقتي")
        expect(form.get_by_role("alert")).to_have_count(0)
        page.goto(BASE + "/budget")
        expect(glance).to_contain_text("الربط متطابق")
        # and taking cash back does not change it either
        expect(page.locator(".card", has_text="صافي الثروة")).to_contain_text("4,900")
        shot(page, "b08d-overview-withdrawn")
        # the portfolio shows the withdrawal as the budget's, and will not delete it from there
        page.get_by_role("link", name="الاستثمار", exact=True).click()
        expect(page.get_by_role("heading", name="لوحة المحفظة", level=1)).to_be_visible()
        page.get_by_label("الدفتر").select_option("real")
        page.get_by_role("link", name="العمليات").first.click()
        expect(page.locator("table tbody tr")).to_have_count(2)
        back_row = page.locator("table tbody tr", has_text="إلى الميزانية")
        expect(back_row.get_by_role("link", name=re.compile("سحب للميزانية"))).to_be_visible()
        back_row.get_by_role("button", name="حذف العملية").click()
        page.get_by_role("button", name="تأكيد الحذف").click()
        expect(status).to_contain_text("مرتبطة بحركة في الميزانية")
        expect(page.locator("table tbody tr")).to_have_count(2)

        # --- a deposit that claims to come from the budget, with no transfer behind it, is flagged on both sides
        page.get_by_role("tab", name="إيداع").click()
        page.get_by_label("المبلغ بالجنيه").fill("123")
        page.get_by_label("ملاحظة").fill("من الميزانية")
        page.get_by_role("button", name="تسجيل إيداع").click()
        expect(page.locator("table tbody tr")).to_have_count(3)
        page.goto(BASE + "/")
        expect(page.get_by_text("الميزانية والمحفظة مش متطابقين")).to_be_visible()
        expect(page.get_by_text("مكتوب إنه من الميزانية")).to_be_visible()
        shot(page, "b08e-link-mismatch")
        page.goto(BASE + "/budget")
        expect(page.get_by_text("الميزانية والمحفظة مش متطابقين")).to_be_visible()
        expect(page.locator(".card", has_text="المحفظة الاستثمارية")).to_contain_text("مش متطابقة")
        page.get_by_role("link", name="الاستثمار", exact=True).click()
        page.get_by_role("link", name="العمليات").first.click()
        stray = page.locator("table tbody tr", has_text="123.00")
        stray.get_by_role("button", name="حذف العملية").click()
        page.get_by_role("button", name="تأكيد الحذف").click()
        expect(page.locator("table tbody tr")).to_have_count(2)
        page.goto(BASE + "/budget")
        expect(page.locator(".card", has_text="المحفظة الاستثمارية")).to_contain_text("الربط متطابق")
        expect(page.get_by_text("الميزانية والمحفظة مش متطابقين")).to_have_count(0)

        # --- removing the budget's line takes the portfolio's withdrawal with it
        page.goto(BASE + "/budget")
        taken = page.locator(".budget-entry", has_text="سحب من المحفظة")
        taken.get_by_role("button", name="حذف الحركة").click()
        taken.get_by_role("button", name=re.compile("تأكيد الحذف")).click()
        expect(status).to_contain_text("اتحذفت الحركة")
        expect(page.locator(".budget-entry", has_text="سحب من المحفظة")).to_have_count(0)
        page.get_by_role("link", name="الاستثمار", exact=True).click()
        page.get_by_role("link", name="العمليات").first.click()
        expect(page.locator("table tbody tr")).to_have_count(1)

        # --- undoing the close is refused once its money was invested; removing the transfer frees it
        page.goto(BASE + "/budget/close")
        page.get_by_role("button", name="تراجع عن آخر إقفال").click()
        page.get_by_role("button", name="أيوه، الغيه").click()
        expect(status).to_contain_text("اتحوّل للمحفظة فعلًا")
        page.goto(BASE + "/budget")
        row = page.locator(".budget-entry", has_text="تحويل للمحفظة")
        row.get_by_role("button", name="حذف الحركة").click()
        row.get_by_role("button", name=re.compile("تأكيد الحذف")).click()
        expect(status).to_contain_text("اتحذفت الحركة")
        expect(page.locator(".stat-card").nth(2)).to_contain_text("4,050")
        page.get_by_role("link", name="الاستثمار", exact=True).click()
        page.get_by_role("link", name="العمليات").first.click()
        expect(page.get_by_text("مفيش عمليات")).to_be_visible()
        page.get_by_label("الدفتر").select_option("paper")

        # --- goals: the emergency fund closes the stock buckets until it is full; an empty field turns it off
        def gates():
            data = page.request.get(BASE + "/api/state?book=real").json()
            return {key: bool((b.get("gate") or {}).get("closed")) for key, b in data["config"]["buckets"].items()}, data["config"]["buckets"]

        before, _ = gates()
        page.goto(BASE + "/budget")
        expect(page.get_by_role("link", name="حدّد الهدف")).to_be_visible()
        page.goto(BASE + "/budget/setup")
        goals = page.locator(".card", has_text="الأهداف")
        goals.get_by_label(re.compile("صندوق الطوارئ")).fill("3")
        goals.get_by_label(re.compile("نسبة الاستثمار")).fill("20")
        goals.get_by_role("button", name="احفظ الأهداف").click()
        expect(status).to_contain_text("الأسهم مقفولة")
        page.goto(BASE + "/budget")
        fund = page.locator(".card", has_text="هدفه 3 شهور")
        expect(fund).to_contain_text("ناقص")
        expect(fund).to_contain_text("الأسهم مقفولة")
        expect(fund.get_by_role("progressbar")).to_be_visible()
        shot(page, "b08f-emergency")
        on, buckets = gates()
        if not (on.get("index") and on.get("active")):
            problems.append(f"emergency gate did not close the stock buckets: {on}")
        if "صندوق الطوارئ" not in (buckets["active"].get("gate") or {}).get("reason", ""):
            problems.append("emergency gate has no reason on the active bucket")
        if "صندوق الطوارئ" not in (buckets["index"].get("gate") or {}).get("reason", ""):
            problems.append("emergency gate dropped nothing onto the index bucket's own reason")
        for key, closed in on.items():
            if key not in ("index", "active") and closed != before[key]:
                problems.append(f"emergency gate touched a non-stock bucket: {key}")
        paper = page.request.get(BASE + "/api/state?book=paper").json()["config"]["buckets"]
        if (paper["active"].get("gate") or {}).get("closed"):
            problems.append("emergency gate leaked into the paper book")
        # the goals page shows what was saved
        page.goto(BASE + "/budget/setup")
        expect(page.locator(".card", has_text="الأهداف").get_by_label(re.compile("صندوق الطوارئ"))).to_have_value("3")
        expect(page.locator(".card", has_text="الأهداف").get_by_label(re.compile("نسبة الاستثمار"))).to_have_value("20")
        # an out-of-range number never leaves the form
        goals = page.locator(".card", has_text="الأهداف")
        target = goals.get_by_label(re.compile("نسبة الاستثمار"))
        target.fill("150")
        if not target.evaluate("e => e.validity.rangeOverflow"):
            problems.append("the investment target accepts more than 100%")
        # the form says so under the field, without a browser bubble, and keeps the cursor there
        expect(goals.get_by_role("alert")).to_contain_text("لازم يكون بين 0 و100")
        expect(target).to_have_attribute("aria-invalid", "true")
        goals.get_by_role("button", name="احفظ الأهداف").click()
        expect(target).to_be_focused()
        expect(status).to_have_count(0)  # nothing was saved: no toast
        target.fill("20")
        expect(goals.get_by_role("alert")).to_have_count(0)
        # and the server refuses it too, with the reason
        refused = page.request.post(BASE + "/api/budget", data={"op": "goals_save", "emergency_months": "3", "invest_target": "150", "op_id": "e2e-range"})
        if refused.status != 400 or "نسبة الاستثمار المستهدفة" not in refused.text():
            problems.append(f"goals_save accepted 150%: {refused.status} {refused.text()[:120]}")
        # empty fields turn both goals off and the gate opens again
        goals.get_by_label(re.compile("صندوق الطوارئ")).fill("")
        goals.get_by_label(re.compile("نسبة الاستثمار")).fill("")
        goals.get_by_role("button", name="احفظ الأهداف").click()
        expect(status).to_contain_text("اتحفظت الأهداف")
        off, _ = gates()
        if off.get("active"):
            problems.append("turning the emergency goal off left the active bucket closed")
        page.goto(BASE + "/budget")
        expect(page.locator(".card", has_text="هدفه")).to_have_count(0)
        expect(page.locator(".card", has_text="صندوق الطوارئ")).to_have_count(0)

        # --- a category with no fixed amount: spending just adds up on it, with nothing to confirm
        page.goto(BASE + "/budget/setup")
        add_category = page.locator("form.budget-add").nth(1)
        add_category.get_by_label("اسم فئة جديدة").fill("مشتريات")
        add_category.get_by_label("المبلغ من كل مرتب").fill("0")
        add_category.get_by_role("button", name="أضف").click()
        expect(status).to_contain_text("مشتريات")
        expect(page.locator(".list__row", has_text="مشتريات")).to_contain_text("مفتوحة")
        page.goto(BASE + "/budget/spend")
        amount = page.get_by_label("المبلغ بالجنيه")
        amount.fill("100")
        page.get_by_role("group", name="الفئة").get_by_role("button", name=re.compile("مشتريات")).click()
        page.get_by_role("group", name="اتدفع من").get_by_role("button", name="بنك تجريبي").click()
        # nothing to confirm: the only note is the one saying the spending just adds up
        expect(page.get_by_role("note")).to_have_count(1)
        expect(page.get_by_label("الناقص يتغطى من")).to_have_count(0)
        expect(page.get_by_role("note")).to_contain_text("فئة مفتوحة: المصروف بيتجمع عليها")
        shot(page, "b04b-spend-open")
        page.get_by_role("button", name="سجّل المصروف").click()
        expect(page.get_by_role("alertdialog")).to_have_count(0)
        expect(status).to_contain_text("بيتجمع عليها")
        amount.fill("50")
        page.get_by_role("button", name="سجّل المصروف").click()
        expect(page.get_by_role("group", name="الفئة").get_by_role("button", name=re.compile("مشتريات"))).to_contain_text("صرفت 150")
        # --- a category that is not in the list is made right here and picked, without leaving the page
        choices = page.get_by_role("group", name="الفئة")
        add_here = choices.get_by_role("button", name="فئة جديدة")
        expect(add_here).to_have_attribute("aria-expanded", "false")
        add_here.click()
        new_name = page.get_by_label("اسم الفئة الجديدة")
        expect(new_name).to_be_focused()
        page.get_by_role("button", name="إلغاء", exact=True).click()
        expect(new_name).to_have_count(0)
        add_here.click()
        # a name that is taken is refused and leaves the form as it was
        new_name.fill("مشتريات")
        page.get_by_role("button", name="أضف واختارها").click()
        expect(status).to_contain_text("فيه فئة باسم")
        expect(new_name).to_have_value("مشتريات")
        # Enter adds the category; it must not send the expense that is half written above
        amount.fill("30")
        new_name.fill("  هدايا   وأعياد  ")
        new_name.press("Enter")
        expect(status).to_contain_text("اتضافت فئة «هدايا وأعياد»")
        expect(choices.get_by_role("button", name=re.compile("هدايا وأعياد"))).to_have_attribute("aria-pressed", "true")
        expect(new_name).to_have_count(0)
        expect(amount).to_have_value("30")
        expect(page.get_by_role("note")).to_contain_text("فئة مفتوحة: المصروف بيتجمع عليها")
        shot(page, "b04c-spend-new-category")
        amount.fill("")

        page.get_by_role("link", name="نظرة عامة").click()
        expect(page.locator(".budget-cat", has_text="مشتريات")).to_contain_text("150")
        expect(page.locator(".budget-cat", has_text="مشتريات")).to_contain_text("مفتوحة")
        expect(page.locator(".budget-cat", has_text="مشتريات").locator(".t-bad")).to_have_count(0)
        shot(page, "b05b-overview-open")

        # --- the app reopens on the interface used last
        page.get_by_role("link", name="الدخل والمصاريف", exact=True).click()
        expect(page.get_by_role("heading", name="ميزانية الشهر", level=1)).to_be_visible()
        shot(page, "b09-budget-mode", full=False)
        page.goto(BASE + "/")
        expect(page).to_have_url(re.compile(r"/budget$"))
        page.get_by_role("link", name="الاستثمار", exact=True).click()
        expect(page.get_by_role("heading", name="لوحة المحفظة", level=1)).to_be_visible()
        shot(page, "b09-invest-mode", full=False)
        page.goto(BASE + "/")
        expect(page.get_by_role("heading", name="لوحة المحفظة", level=1)).to_be_visible()
        expect(page).to_have_url(re.compile(r":\d+/$"))

        # --- phone
        phone = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ar-EG",
                                    storage_state=ctx.storage_state(), is_mobile=True, has_touch=True)
        mp = phone.new_page()
        mp.on("pageerror", lambda e: problems.append(f"mobile pageerror: {e}"))
        for path, name in (("/budget", "b10-mobile-overview"), ("/budget/spend", "b11-mobile-spend"), ("/budget/income", "b12-mobile-income"),
                           ("/budget/close", "b13-mobile-close"), ("/budget/setup", "b14-mobile-setup")):
            mp.goto(BASE + path)
            mp.wait_for_selector(".bento .card")
            overflow = mp.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            if overflow > 1:
                problems.append(f"mobile {path} scrolls sideways by {overflow}px")
            shot(mp, name)
        # the switch still fits on the narrowest phones
        mp.set_viewport_size({"width": 320, "height": 700})
        mp.goto(BASE + "/budget")
        mp.wait_for_selector(".mode-switch")
        clipped = mp.locator(".mode-switch a").evaluate_all("els => els.filter(e => e.scrollWidth > e.clientWidth + 1).length")
        overflow = mp.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        if clipped or overflow > 1:
            problems.append(f"mode switch does not fit at 320px (clipped={clipped}, overflow={overflow})")
        shot(mp, "b16-mobile-narrow", full=False)
        mp.set_viewport_size({"width": 390, "height": 844})
        mp.goto(BASE + "/budget/setup")
        mp.wait_for_selector(".bento .card")
        # on a phone each setup row has one options button that opens full-size, labelled actions
        expect(mp.get_by_role("button", name="أرشفة")).to_have_count(0)
        mp.get_by_role("button", name="خيارات").first.click()
        menu = mp.locator(".budget-menu")
        for label in ("تعديل", "أرشفة", "لفوق", "لتحت", "حذف"):
            expect(menu.get_by_role("button", name=label, exact=True)).to_be_visible()
        sizes = menu.get_by_role("button").evaluate_all("els => els.map(e => e.getBoundingClientRect().height)")
        if min(sizes) < 40:
            problems.append(f"setup row actions are too small to tap: {sizes}")
        shot(mp, "b15-mobile-setup-menu")
        menu.get_by_role("button", name="حذف", exact=True).click()
        expect(mp.get_by_role("button", name="تأكيد الحذف")).to_be_visible()
        mp.get_by_role("button", name="إلغاء").click()
        phone.close()
        browser.close()

    if problems:
        print("PROBLEMS:")
        for item in problems:
            print("  -", item)
        sys.exit(1)
    print("budget e2e ok")


if __name__ == "__main__":
    main()
