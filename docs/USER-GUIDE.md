# Mess Pro user guide · ব্যবহারের নিয়ম

A month in your mess, step by step. Works on any phone or laptop browser; no app store needed.
(Bangla names of each button are in brackets. Switch the app's language with **বাংলা / English** at the top.)

- [For everyone](#for-everyone)
- [For the manager](#for-the-manager)
- [Month end](#month-end)
- [Google Sheet (optional)](#google-sheet-optional)
- [Questions](#questions)

---

## For everyone

### 1. Sign in · সাইন ইন
Open **[mess-pro-app.vercel.app](https://mess-pro-app.vercel.app)**, type your email and tap **Send code**.
A 6-digit code arrives by email; type it in. No password to remember.

> **Install it like an app:** Android: [download the app](https://muktaditbf.github.io/mess-pro/), or Chrome → menu → **Add to Home screen**. iPhone Safari → Share → **Add to Home Screen**.

### 2. Join your mess · মেসে যোগ দিন
Your manager either:
- sends you the **6-letter join code**: tap **Join with a code** (কোড দিয়ে যোগ দিন), type it, and wait for approval; or
- adds your email: just sign in, and you're in.

### Make it yours · চেহারা
Tap the palette button at the top to switch **light or dark** and pick your **accent colour** (green, blue, orange or mint). The choice stays on your phone.

### 3. Your meals every day · প্রতিদিনের মিল
On **Today** (আজ) you see four tiles: today's and tomorrow's **breakfast** (সকালের মিল) and **dinner** (রাতের মিল). The switch shows if the meal is on.

1. Tap a tile.
2. Choose **On**, **Half** or **Off**, and add **guests** with **+**.
3. Tap **Send for approval** (or **Save** if you're a manager).

- Each meal **locks** at its cutoff (for example breakfast at 11:59 pm the night before, dinner at 2 pm). After that only a manager can change it.
- If you don't change anything, your **regular meals** count when the meal locks. Days you've planned ahead count straight away.
- Going home for a few days? **Meals → Going away** turns your meals off for those dates.

### 4. Tell the group · গ্রুপে জানান
Tap **Send on WhatsApp**. The meal update is copied and your mess's group opens: paste and send.

### 5. Add bazar or a deposit · বাজার বা জমা
Tap the round **+** button.
- **Bazar** (বাজার): amount, what was bought, who went, whose money was used, and a photo of the receipt if you have one. If you paid from your own pocket, choose **your own money**: the amount is added to your deposits automatically, so you never need to add a deposit yourself.
- **Deposit** (জমা): amount and how you paid (cash, bKash, Nagad with TrxID).

A member's entry waits until a manager approves it; it then counts for everyone.

Made a mistake? Open the entry and **hold** the delete button for 2 seconds. An **Undo** button then appears for a moment and brings it back, photo included.

### 6. Check your money · আপনার হিসাব
The top of **Today** shows your balance: green = you get money back, red = you owe.
**Money → The math** (টাকা → হিসাবটা দেখুন) shows exactly how it was worked out.

---

## For the manager

### Create the mess · মেস তৈরি
After signing in, tap **Create your mess**, give it a name and your name. You're the first manager.

### Add people · সদস্য যোগ
On **Mess** (মেস):
- **Invite**: share the join code in your WhatsApp group. New requests appear at the top for you to approve.
- **Add by email**: email, name, role (member or manager). If they replace someone already in the list without an account, choose them under **Who is this?**: their history stays with them.
- **Someone without a phone**: add them by name. You tap their meals for them.
- **Remove from mess**: tap a person → **Remove from mess**. With no history they're deleted; otherwise today becomes their last day and their history stays.

### Settings · সেটিংস
**Mess → Settings**: meal cutoff times, how bills are collected, your WhatsApp group link, and the Google Sheet.

### Approvals · অনুমোদন
Members' meal changes, bazar and deposits appear under **Needs your attention** on Today. Tap to approve or refuse.

### Bills · বিল
**+ → Bill**: rent, wifi, electricity, cook and more. Split by the days each person stayed, or set each person's amount.
Choose who collects it; tick who has paid. **Money → Bills** shows who still owes what.

### Send to cook · রাঁধুনিকে পাঠান
On Today, **Cooking today** shows how many meals to cook. **Send to cook** opens WhatsApp with the count.

---

## Month end

Nothing to calculate.

1. **Money → Balances**: who gets money back, who owes, and why.
   Someone already owed money before Mess Pro? **+ → Previous due** (managers): their balance starts from it.
2. **Money → Statement**: print it, save it as PDF, share it on WhatsApp, or download it as Excel.
3. On the **1st**, the month closes by itself. Leftover balances move into the new month, and the old month is locked.

---

## Google Sheet (optional)

Prefer to also keep a spreadsheet? Mess Pro keeps one up to date for you.

1. Make a Google Sheet.
2. Share it as **Editor** with the address shown in **Mess → Settings → Google Sheet**.
3. Paste the sheet's link there and tap **Connect**.

A tab per month appears and follows every change in the app within seconds. Managers can also change meals,
and the date, amount and description of existing bazar and deposit rows, in the sheet; the app takes them in
within a minute. Share edit access only with managers.

---

## Questions

**Is our data private?** Yes. Only your mess's members see it. Nobody else, including other messes, can.

**Someone wants to look without an account (a guardian, a new member)?**
**Mess → Guest view → Turn on**, then share the link. They can look, not change anything. Turn it off any time.

**Does it cost money?** Using the hosted app is free. You can also run your own copy: see [SELF-HOSTING.md](SELF-HOSTING.md).

**Found a problem?** [Open an issue](https://github.com/Muktaditbf/mess-pro/issues/new/choose).
