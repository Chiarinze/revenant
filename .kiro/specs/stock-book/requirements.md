# Requirements Document

## Introduction
The stock book is the first demo app on the Revenant skeleton: a market trader's stock and sales book that works fully offline on a cheap Android phone, and syncs between the trader's phones (for example the owner and a shop assistant) when there is network. It shows the skeleton's guarantees in a real workflow: counters that add up across offline phones, natural keys that stop duplicate products, and honest sync status.

## Glossary
- **Shop:** one Revenant space; all phones that join the same shop share its data.
- **Join link:** a URL containing the shop's space ID, used to add another phone.
- **Kobo:** prices are stored as whole kobo (₦1 = 100 kobo), so money adds up exactly.

## Requirements

### 1. Setting up a shop
1. WHEN the app opens with no shop on this phone, THE SYSTEM SHALL offer "Start a new shop" (creates a space with generateSpaceId) and "Join a shop" (paste or open a join link).
2. WHEN a shop exists, THE SYSTEM SHALL open it straight away, offline included.
3. THE SYSTEM SHALL show a join link and a QR code for the current shop so a second phone can join.
4. WHEN the app is opened through a join link, THE SYSTEM SHALL join that shop and remember it.

### 2. Products
1. THE SYSTEM SHALL let the trader add a product with a name, a unit (e.g. bag, carton, piece) and a selling price in naira.
2. WHILE the trader types a product name, THE SYSTEM SHALL suggest existing products whose names normalise to the same key or contain the typed text, to avoid duplicates.
3. WHEN two phones add a product whose names normalise to the same key, THE SYSTEM SHALL show one product with both phones' stock changes.
4. THE SYSTEM SHALL let the trader edit a product's unit, price and notes, and fix the spelling of its name.
5. THE SYSTEM SHALL let the trader delete a product.

### 3. Stock and sales
1. THE SYSTEM SHALL let the trader add stock to a product (restock) as a whole number.
2. THE SYSTEM SHALL let the trader record a sale of a whole-number quantity, which reduces stock and saves the sale with its price at the time.
3. WHEN stock would go below zero, THE SYSTEM SHALL still record the sale (phones may be offline) and clearly mark the product as "check stock".
4. THE SYSTEM SHALL highlight products at or below a low-stock level the trader can set per product (default 3).
5. THE SYSTEM SHALL show today's total sales in naira and the number of sales, calculated from the sales list.

### 4. Sync status
1. THE SYSTEM SHALL show the shop's status (offline, connecting, syncing, synced) and the number of records waiting to sync.
2. THE SYSTEM SHALL mark each product and each recent sale as "on this phone" until it is synced.
3. THE SYSTEM SHALL never block an action while offline.

### 5. Works offline and installs
1. THE SYSTEM SHALL be an installable web app that loads and works offline after the first visit.
2. THE SYSTEM SHALL prompt the trader to install it, and explain that installing keeps data safer on the phone.
3. THE SYSTEM SHALL be usable on a 360 px wide screen with large touch targets, and fast on a low-end Android phone.

### 6. Honesty
1. THE SYSTEM SHALL state in the app that this is a demo and that anyone with the join link can see the shop's data.