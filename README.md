# Obsessed with Ishleen: website

The personal brand website for **Ishleen Kaur**, at **ishleenkaur.com**.
*Look good. Feel good. Live better.*

The site is plain HTML, CSS and JavaScript, so there is nothing to install or build.
GitHub Pages hosts it for free, and any change you save on GitHub goes live within a minute or two.

---

## Contents

1. [Add, edit or remove a product](#1-add-edit-or-remove-a-product)
2. [Update your stats, storefront links and brands](#2-update-your-stats-storefront-links-and-brands)
3. [Replace placeholder images](#3-replace-placeholder-images)
4. [Deploy on GitHub Pages and connect ishleenkaur.com](#4-deploy-on-github-pages-and-connect-ishleenkaurcom)
5. [Other things you can edit](#5-other-things-you-can-edit)
6. [Where everything lives](#6-where-everything-lives)

---

## How to edit any file on GitHub (read this first)

1. Open the repository on github.com and click the file (for example `data` → `products.json`).
2. Click the **pencil icon** (top right of the file, "Edit this file").
3. Make your change.
4. Click the green **Commit changes…** button, add a short note such as "Add new lip liner", and click **Commit changes** again.
5. Wait 1 to 2 minutes, then refresh your website. If you don't see the change, refresh again, or open the page in a private browsing window.

---

## 1. Add, edit or remove a product

All products on the Shop page come from one file: **`data/products.json`**.
You never need to touch any HTML to change products.

### The easy way: Site Studio (recommended)

Go to **https://ishleenkaur.com/product-studio** on your phone or computer. Bookmark it, because it isn't linked anywhere on the site.

The Site Studio has a tab for each kind of update:

| Tab | What you can change |
|---|---|
| **Products** | Add, edit, reorder and delete products, upload product photos, mark favourites, remove the samples. Saves instantly. |
| **Stats & brands** | Followers and views for each platform (the "last updated" date sets itself), and the brands you've worked with. |
| **Videos** | The "Latest videos" cards on the Home page: title, label, link and thumbnail. Add, remove or reorder them (up to 6). |
| **Shop setup** | The Shop's categories (add, rename, reorder, remove) and the storefront buttons (Amazon, LTK, or any others). |
| **Photos** | Your portrait, About photo, Planner preview and the link-preview image, cropped to the right size automatically. |
| **About story** | The heading and story on the About page. Leave an empty line between paragraphs. |
| **Announcement** | An optional bar across the top of every page, with a message and a link. Switch it on or off. |
| **Contact & social** | Your collabs and PR emails, social handle and links (changed on every page at once), and the email sign-up connection. |
| **Search & sharing** | The title and description each page shows in Google and in link previews. |

Every tab except Products has a **Save** button. A dot on a tab means it has unsaved changes.
After each save, the **live status** line shows "Publishing…" and then "Live ✓" once everyone can see the change.

Products are saved to `data/products.json` on GitHub straight away, and the live Shop page updates in about a minute.
It always writes a clean, valid file and fixes small mistakes for you: it adds a missing `https://`, tidies spaces and fixes category spellings, so the Shop page can't break.
Photos you upload are shrunk to 800 px and saved in `assets/images/products/`.

**First time only:** the studio needs a GitHub access key so it's allowed to save:

1. On GitHub, go to **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token** (direct link: <https://github.com/settings/personal-access-tokens/new>).
2. **Token name:** `Site Studio`. **Expiration:** up to 1 year (set a reminder to make a new one).
3. **Resource owner:** the account that owns this repository.
4. **Repository access:** *Only select repositories* → `obsessedwithishleen`.
5. **Permissions** → **Repository permissions** → **Contents** → **Read and write**. Leave everything else as it is.
6. Click **Generate token**, copy it, paste it into the studio and tap **Connect**. Tick *Remember on this device* so you only do this once per phone or computer.

About safety:

- The studio page itself isn't secret: anyone who guesses the address can open it, and search engines are asked not to list it. But nobody can change anything without your access key.
- The key is stored only in your own browser, never in the repository. Don't paste it into any file on GitHub, and don't share it.
- Tap **Disconnect** to remove the key from a device. If a device is lost or you think the key leaked, delete the token on the same GitHub page and make a new one.
- The studio saves to the `main` branch by default. If your site publishes from a different branch, change it under *Advanced* when you connect.

If you'd rather edit the file by hand, follow the steps below.

### Add many products at once (CSV import)

On the Site Studio's **Products** tab, tap **Import from CSV**.

1. Tap **Download a CSV template** and open it in Excel, Numbers or Google Sheets.
2. Keep the first row (the column names) and add one product per row:

   | Column | What to put | Needed? |
   |---|---|---|
   | `name` | Product name | Yes |
   | `brand` | Brand | No, but helps spot duplicates |
   | `category` | One of your shop categories, e.g. `Lips` or `Skincare` | Yes |
   | `link` | Your affiliate link | Yes |
   | `image` | A web address of a photo (or `assets/images/products/…`) | No |
   | `note` | Your short note (up to 300 characters) | No |
   | `featured` | `yes` to make it a Favourite | No |

3. Save it as **CSV** (File → Save as / Download → CSV). An Excel `.xlsx` file won't import.
4. Pick the file. A preview shows every row as **New**, **Duplicate** or **Problem**. Nothing is saved yet.
5. Tap **Import**. The new products go to the top of your list, in the file's order, as one save.

**Duplicates are skipped automatically:** a row is skipped if it has the same link as a product already in your shop (for Amazon, the same product code even if the links look different), the same brand and product name, or repeats an earlier row in the file. Rows with a missing name, a missing or broken link, or a category your shop doesn't have are skipped too, and the preview says why. Add a new category in **Shop setup** first if you need one.

Short `amzn.to` links can't be matched to full Amazon links, so use the same kind of link each time.

### What a product looks like

```json
{
  "name": "Lip Liner in Rosewood",
  "brand": "Brand Name",
  "category": "lips",
  "image": "assets/images/products/rosewood-liner.jpg",
  "link": "https://amzn.to/your-affiliate-link",
  "note": "The base of my everyday lip combo. Creamy and long-lasting.",
  "featured": false
}
```

| Field | What to put | Required? |
|---|---|---|
| `name` | Product name | Yes |
| `brand` | Brand name | Recommended |
| `category` | Exactly one of: `lips`, `makeup`, `skincare`, `hair` (lowercase) | Yes, for the filters |
| `image` | Path to an image in your repository (see section 3), or a full `https://` image address | Recommended |
| `link` | Your affiliate link | Yes |
| `note` | One or two sentences about why you love it | Optional |
| `featured` | `true` shows it first with a "Favourite" badge, otherwise `false` | Optional |

A product without a `name` or a `link` is skipped automatically.

### Add a product

1. Open `data/products.json` and click the pencil icon.
2. Find the line `"products": [`. Your products are listed under it.
3. Paste the example above **right after** `"products": [`, then type **a comma** after its closing `}`, so it looks like this:

```json
  "products": [
    {
      "name": "My NEW product",
      ...
      "featured": false
    },
    {
      "name": "A product that was already there",
      ...
    }
  ]
```

4. Change the words between the quotes, then commit.

### Edit a product

Change the text between the quotes, then commit. Keep the quote marks `"` around every value except `true` and `false`.

### Remove a product

Delete everything from its opening `{` to its closing `}`, together with **one** comma next to it, then commit.

### Remove the 4 sample products

The four products whose names start with `SAMPLE:` (and that have `"sample": true`) are only there to show the layout.
Delete them once you've added your own. The `"sample": true` line just adds a "Sample" badge; don't use it on real products.

### The rules that keep the file working

- Every product is wrapped in `{ }`.
- Products are separated by a comma, and there is **no comma after the last product**.
- Every line inside a product ends in a comma **except the last one** (`"featured"`).
- Text goes in straight double quotes `"like this"`. Curly quotes `“ ”` from Notes or Word will break the file.
- If your text needs a double quote inside it, write `\"` instead (for example `"note": "My \"holy grail\" liner"`), or use a single quote `'`.

If the Shop page shows **"Oops, my favourites are taking a little break"**, the file has a typo.
Copy everything in `products.json` into [jsonlint.com](https://jsonlint.com) and click **Validate JSON**. It points to the line with the problem, which is usually a missing or extra comma.

### Linking to one category

You can link straight to a category, for example in your Instagram bio:

- `https://ishleenkaur.com/shop#lips`
- `https://ishleenkaur.com/shop#makeup`
- `https://ishleenkaur.com/shop#skincare`
- `https://ishleenkaur.com/shop#hair`

---

## 2. Update your stats, storefront links and brands

**The easy way:** the **Stats & brands** and **Shop setup** tabs in the Site Studio (section 1).

By hand: these all live in **`data/settings.json`**. Edit it the same way as `products.json`, and the same comma and quote rules apply.
Don't change `categories`, `videos`, `announcement`, `contact`, `social` or `signup` by hand: the Site Studio also updates the website pages when they change, so edit those in the studio.

### Storefront links (Shop page buttons)

```json
"storefronts": [
  {
    "label": "Amazon storefront",
    "url": "https://www.amazon.ca/shop/obsessedwithishleen"
  },
  {
    "label": "LTK storefront",
    "url": "https://www.shopltk.com/explore/obsessedwithishleen"
  }
],
```

Paste each real link between the quotes after `"url":`. The addresses above are examples only, so copy your real links from Amazon and LTK.
While a `url` is empty (`""`), its button shows "coming soon" and can't be clicked, so there is never a broken link.

### Stats (Work with me page)

```json
"stats": {
  "lastUpdated": "2026-12-01",
  "platforms": [
    {
      "platform": "Instagram",
      "icon": "instagram",
      "followers": "12.4K",
      "views": "250K",
      "viewsLabel": "Monthly views"
    },
    ...
```

- Type `followers` and `views` **exactly as you want them shown**, for example `"12.4K"`, `"1.2M"` or `"8,500"`.
- `viewsLabel` is the small label under the views number, for example `"Monthly views"` or `"Avg. views"`.
- `lastUpdated` is the date you updated the numbers, written YEAR-MONTH-DAY. The page shows it as "Last updated December 2026".
- Don't change `icon`. It must stay `instagram`, `tiktok` or `youtube`.

### Brands you've worked with (Work with me page)

```json
"brandsFeatured": ["Brand One", "Brand Two", "Brand Three"]
```

While the list is empty (`[]`), the "Brands I've worked with" section is hidden. Add names in quotes, separated by commas, and it appears automatically.

---

## 3. Replace placeholder images

**The easy way:** the **Photos** tab (portrait, About photo, Planner preview, link-preview image) and the **Videos** tab (video thumbnails) in the Site Studio.

All images are in **`assets/images/`**. Each placeholder is a pink or cream box that says "PLACEHOLDER" and shows its own file name.

**The easy way:** upload your photo with **exactly the same file name**, and it replaces the placeholder with no code changes.

1. Open the `assets/images` folder on GitHub.
2. Click **Add file** → **Upload files**.
3. Drag in your photo, renamed to match the placeholder (for example `about-photo.jpg`).
4. Click **Commit changes**. GitHub replaces the old file.

| File | Where it appears | Best size and shape |
|---|---|---|
| `portrait.webp` | Home page, top | 800 × 1000 px, portrait (4:5). Must be a WebP file with this exact name |
| `about-photo.jpg` | About page | 800 × 1000 px, portrait (4:5) |
| `video-1.jpg`, `video-2.jpg`, `video-3.jpg` | Home page, "Latest videos" | 540 × 960 px, vertical (9:16) |
| `planner-preview.jpg` | Planner page | 800 × 1000 px, portrait (4:5) |
| `og-image.jpg` | The preview picture when your link is shared on social media or in messages (now your logo) | 1200 × 630 px, landscape. After replacing it, change `?v=2` to `?v=3` in each page's `og:image` and `twitter:image` lines so apps fetch the new one |
| `product-sample-1.jpg` to `-4.jpg` | Sample products (delete them when you delete the samples) | 600 × 600 px, square |
| `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, and `favicon.ico` (in the main folder) | Browser tab icon and phone home-screen icons (your logo) | Square: 32, 180, 192 and 512 px PNGs |
| `logo.svg` / `logo.png` | Your logo: "Obsessed with" over "Ishleen". Transparent background, for light backgrounds | SVG stays sharp at any size |
| `logo-light.svg` / `logo-light.png` | The same logo with light text, for dark backgrounds | |
| `logo-social.png`, `logo-social-dark.png` | Profile picture for Instagram, TikTok and YouTube (they don't accept SVG) | 1080 × 1080 px |

**Product images:** upload them to `assets/images/products/` (to create the folder, type `products/` before the file name when uploading), use square photos around 600 × 600 px, and put the path in `products.json`, for example `"image": "assets/images/products/rosewood-liner.jpg"`.
Use your own photos. Amazon's rules don't allow copying product images from its website.

**Keep the site fast:** before uploading, shrink each photo at [squoosh.app](https://squoosh.app) (free). Aim for under 200 KB per image. Photos straight from a phone are often 3 to 5 MB, which makes the site slow on mobile data.

**Using a different file name or format** (for example `about-photo.webp`): search the HTML files for the old name and change it there too.

---

## 4. Deploy on GitHub Pages and connect ishleenkaur.com

### Step 1: Turn on GitHub Pages

1. Make sure the website files are on the **`main`** branch.
2. In the repository, go to **Settings** → **Pages** (left menu).
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Set **Branch** to **`main`**, folder **`/ (root)`**, and click **Save**.
5. Under **Custom domain**, type `ishleenkaur.com` and click **Save**. (The `CNAME` file in this repository already contains this.)

### Step 2: Add DNS records at your domain registrar

Log in where you bought ishleenkaur.com (GoDaddy, Namecheap, Squarespace Domains, Cloudflare, etc.) and open the **DNS settings** for the domain.

**First, delete** any existing `A`, `AAAA` or `CNAME` records for `@` and `www` that point somewhere else, such as a "parked" page or website builder.
**Leave your email records (`MX`, and `TXT` records for email) alone**, so collabs@ and pr@ keep working.

Then add these records. Some registrars call the Host field "Name", and write `@` as blank or `ishleenkaur.com`.

| Type | Host / Name | Value / Points to |
|---|---|---|
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| AAAA | `@` | `2606:50c0:8000::153` |
| AAAA | `@` | `2606:50c0:8001::153` |
| AAAA | `@` | `2606:50c0:8002::153` |
| AAAA | `@` | `2606:50c0:8003::153` |
| CNAME | `www` | `jsdreamworks.github.io` |

The `www` record uses the name of the GitHub account that owns this repository (here, `jsdreamworks`). If you move the repository to another account, change it to `THAT-ACCOUNT-NAME.github.io`.

With these records, both `ishleenkaur.com` and `www.ishleenkaur.com` work, and `www` redirects to `ishleenkaur.com`.

DNS changes can take anywhere from a few minutes to 24 hours (rarely up to 48) to spread.

### Step 3: Turn on HTTPS (the padlock)

1. Go back to **Settings** → **Pages**.
2. Wait until the Custom domain box shows a green **"DNS check successful"**.
3. GitHub then creates a free security certificate for you. This can take up to 24 hours. Until it's ready, the HTTPS checkbox is greyed out.
4. Tick **Enforce HTTPS**. Now everyone is sent to the secure `https://` version of the site.

If DNS check fails: double-check the records above for typos, make sure the old records are deleted, wait a few hours, then click **Remove** and re-enter the custom domain to make GitHub check again.

### Step 4 (recommended): Verify your domain

This stops anyone else from pointing ishleenkaur.com at their own GitHub site.

1. Click your profile picture (top right of GitHub) → **Settings** → **Pages** (under "Code, planning, and automation").
2. Click **Add a domain**, enter `ishleenkaur.com`, and follow the steps. GitHub gives you one `TXT` record to add at your registrar.

### Preview the site on your computer (optional)

The Shop and Work with me pages load their data with JavaScript, so opening the HTML file directly (double-clicking it) shows a loading error. Run a tiny local server instead. In a terminal, inside this folder:

```bash
npx serve .
```

Then open the address it prints (usually <http://localhost:3000>). This needs Node.js installed. Like GitHub Pages, it understands addresses without `.html`, such as `/shop`.

---

## 5. Other things you can edit

These are in the HTML files. Edit them on GitHub with the pencil icon, change only the words between the tags, and leave the `<…>` parts as they are.

- **Intro text on the Home page:** `index.html`, the section marked `SHORT INTRO`.
- **Latest videos on the Home page:** use the **Videos** tab in the Site Studio.
- **Your story:** the Site Studio's **About story** tab. The current text is a starting draft; replace it with your own words.
- **Planner features list:** `planner.html`.
- **Colours and fonts:** the top of `css/style.css`, section 1. Every colour is a variable (for example `--color-accent: #F4C2C2;`). Change it once and it updates everywhere.
- **Marked areas:** some pages contain lines like `<!-- studio:videos:start -->` and `<!-- studio:videos:end -->`. The Site Studio replaces everything between them, so don't delete those lines, and make changes there in the studio rather than by hand.
- **Menu and footer:** these are copied in every page (`index.html`, `shop.html`, `work-with-me.html`, `about.html`, `contact.html`, `planner.html`, `404.html`). If you change one, change them all.
- **New pages:** add them to the menu on every page and to `sitemap.xml`. Link to them **without** `.html`: a file called `faq.html` is linked as `href="faq"` and lives at `ishleenkaur.com/faq`.

### Page addresses (no .html)

Every link on the site leaves off `.html`, so the addresses are short and clean: `ishleenkaur.com/shop`, `/work-with-me`, `/about`, `/contact`, `/planner`. GitHub Pages finds the matching `.html` file automatically. Old addresses with `.html` still work, so nothing breaks if someone shares one.

### Connect the email sign-up forms

**The easy way:** in the Site Studio, open **Contact & social**, pick your email service under "Email sign-up forms", and paste the form address. The steps below do the same by hand.

The sign-up forms on the Home and Planner pages are ready to go, but GitHub Pages can't store email addresses.
Until you connect an email service, a visitor who signs up sees a friendly "the list isn't open quite yet" message, and nothing is saved.

To connect one:

1. Create a free account with an email service such as **Kit** (formerly ConvertKit), **Mailchimp** or **MailerLite**, and create a sign-up form there.
2. Find its **embed** / **HTML form** code and copy the address inside `action="…"`.
3. In `index.html` and `planner.html`, find `action="#"` on the sign-up form (search for `EMAIL SIGN-UP FORM`) and replace `#` with that address.
4. Check the email field's name. This site uses `name="email"`. Mailchimp expects `name="EMAIL"`, and other services show the name in their embed code. Make them match.

Mailchimp and similar services also add hidden fields to their embed code. If yours does, copy those `<input type="hidden" …>` lines inside the `<form>` too.

---

## 6. Where everything lives

```
index.html          Home
shop.html           Shop my favorites (products come from data/products.json)
work-with-me.html   Media kit (stats and brands come from data/settings.json)
about.html          About
contact.html        Contact
planner.html        Planner (coming soon)
404.html            "Page not found" page
css/style.css       All styles: colours and fonts are at the top
js/main.js          Menu, sign-up forms, stats (shared by every page)
js/shop.js          Builds the Shop page
data/products.json  YOUR PRODUCTS
data/settings.json  YOUR STATS, STOREFRONT LINKS AND BRANDS
product-studio.html Private Site Studio for updating the site (not linked anywhere)
js/studio.js        Makes the Site Studio work
assets/images/      All images and icons
CNAME               Tells GitHub Pages to use ishleenkaur.com
robots.txt          Tells search engines they can read the site
sitemap.xml         List of pages for search engines
.nojekyll           Tells GitHub Pages to serve the files exactly as they are
```

**Privacy:** the site has no tracking, cookies or analytics. The only outside service it loads is Google Fonts, which provides the two fonts.
