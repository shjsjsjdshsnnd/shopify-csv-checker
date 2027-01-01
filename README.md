# Shopify product CSV checker

A free checker for Shopify product CSV files. It finds the problems that make Shopify reject a product import, or import it with wrong prices and garbled text, and names the rows and the fix for each one.

**Open the checker:** https://shjsjsjdshsnnd.github.io/shopify-csv-checker/?utm_source=github

It runs in your browser. The file is not uploaded, and there is no sign-up.

## What it checks

- **File format:** UTF-8 encoding, comma separators, rows that spill into extra columns, duplicate columns
- **Text:** garbled accents such as `CafÃ©`
- **Prices:** currency signs, decimal commas, and values like `1,299` that could mean two things
- **Products and variants:** empty or invalid handles, duplicate variants, several variants without option values
- **Excel damage:** barcodes turned into `1.23457E+11`
- **Values:** yes/no columns, Status, stock quantities, weights with units, image links

It covers the most common causes, not every rule Shopify applies, so a file with no problems found can still fail to import. It does not check quotation marks or mixed line endings. For those, use the line finder on the "Illegal quoting" page below.

## Help with one error

- ["Illegal quoting" and "Any value after quoted field isn't allowed"](https://shjsjsjdshsnnd.github.io/shopify-csv-checker/help/illegal-quoting.html)
- ["Missing headers: Title" although the column is there](https://shjsjsjdshsnnd.github.io/shopify-csv-checker/help/missing-headers-title.html)
- ["The variant 'Default Title' already exists"](https://shjsjsjdshsnnd.github.io/shopify-csv-checker/help/default-title-already-exists.html)
- [Product images missing after the import](https://shjsjsjdshsnnd.github.io/shopify-csv-checker/help/images-not-importing.html)
- [Prices 100 times too high](https://shjsjsjdshsnnd.github.io/shopify-csv-checker/help/prices-100-times-too-high.html)
- [Accents and symbols garbled](https://shjsjsjdshsnnd.github.io/shopify-csv-checker/help/accents-special-characters-garbled.html)
- [Barcodes or SKUs turned into 1.23457E+12](https://shjsjsjdshsnnd.github.io/shopify-csv-checker/help/barcode-sku-scientific-notation.html)
- [Status, inventory policy or fulfillment service rejected](https://shjsjsjdshsnnd.github.io/shopify-csv-checker/help/status-inventory-policy-fulfillment-service.html)

All of them together: [guide to Shopify product CSV import errors](https://shjsjsjdshsnnd.github.io/shopify-csv-checker/guide.html)

## If you'd rather not fix the file by hand

The checker only finds problems. We also sell a cleaner that fixes what can be fixed safely, lists every change, and does not guess a value that could mean two things:

- [Shopify Product CSV Cleaner on Apify](https://apify.com/predictable_foothold/shopify-product-csv-cleaner?utm_source=github&utm_medium=readme): US$0.50 per cleaned file
- [Offline version](https://payhip.com/b/QDyt3): US$19 once, a download that runs on your own computer

## Privacy

Checking happens in the page with JavaScript, on your computer. The site counts visits with GoatCounter, without cookies: page views, the site a visitor came from, that a check was finished, and clicks from here to the cleaner or its download. Nothing about your file or its result is sent.

An independent tool, not made by or affiliated with Shopify. Shopify is a trademark of Shopify Inc.
