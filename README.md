# CampusXchange: backend + database

Stack: **Node.js + Express** (server), **MongoDB + Mongoose** (database), **JWT + bcrypt** (login).
The front end is `public/index.html`. The server shows it at http://localhost:5000.

## 1. Run it (first time)

1. Install **Node.js** (LTS) from nodejs.org.
2. Open a terminal inside this folder and run: `npm install`
3. Copy `.env.example` to a new file named `.env` (see step 2 for the database address).
4. *(optional)* `npm run seed` adds demo users and items. Login: `asha@college.edu` / `Demo@1234`
5. `npm start`, then open **http://localhost:5000**

## 2. Get a database (pick ONE)

**A. MongoDB Atlas (free, cloud, recommended: nothing to install)**
1. Sign up at mongodb.com/atlas, create a free **M0** cluster.
2. *Database Access* -> add a database user (username + password).
3. *Network Access* -> add IP `0.0.0.0/0` (allow from anywhere; fine for a college project).
4. *Connect* -> *Drivers* -> copy the connection string into `.env` as `MONGO_URI`, replacing `<password>`
   and adding the database name `campusxchange` before the `?`.

**B. Local MongoDB**: install MongoDB Community Server and keep `MONGO_URI=mongodb://127.0.0.1:27017/campusxchange`.

Tip: install **MongoDB Compass** (free app) to see your collections and documents. Good for screenshots.

## 3. Folder map

| File | What it does |
|---|---|
| `server.js` | starts Express, connects to MongoDB, serves the site |
| `models/` | **Mongoose schemas** = the database design (User, Listing, Request, Review, Report) |
| `routes/` | the API: each route does a CRUD operation on a model |
| `middleware/auth.js` | checks the login token |
| `seed.js` | demo data |

## 4. Database design (collections)

- **User**: name, phone, email (unique), password (hashed), alerts[], wishlist[] -> Listing ids
- **Listing**: owner -> User, title, desc, cat, cond, type (sell/donate), price, status (available/sold/donated), flagged
- **Request**: listing -> Listing, requester -> User, owner -> User, msg, status (Pending/Accepted/Rejected/Completed)
- **Review**: seller -> User, reviewer -> User, rating 1-5, comment (unique per seller+reviewer)
- **Report**: listing -> Listing, reporter -> User, reason (unique per listing+reporter)

## 5. CRUD in this project

| Operation | Example in the app | Route | Mongoose call |
|---|---|---|---|
| **C**reate | Register / post item / send request | `POST /api/auth/register`, `POST /api/listings`, `POST /api/requests` | `Model.create()` |
| **R**ead | Browse items, my listings, profile | `GET /api/listings`, `/listings/mine`, `/me` | `find()`, `findById()` |
| **U**pdate | Edit listing, accept request, edit profile | `PUT /api/listings/:id`, `/requests/:id`, `/me` | `save()`, `findByIdAndUpdate()` |
| **D**elete | Delete listing | `DELETE /api/listings/:id` | `deleteOne()` |

## 6. For your report: MongoDB vs the other technologies

| | MongoDB (used) | MySQL / PostgreSQL | Firebase (Firestore) |
|---|---|---|---|
| Type | NoSQL, documents (JSON-like) | Relational, tables + rows | NoSQL cloud, documents |
| Schema | flexible, defined by Mongoose | strict, defined with `CREATE TABLE` | flexible |
| Relations | references (`ref`) + `populate` | foreign keys + `JOIN` | references, no joins |
| In this project | users, listings... as collections | `users`, `listings` tables; `listings.owner_id` FOREIGN KEY -> `users.id` | could replace the server using Firestore + Firebase Auth |
| Good for | fast development with JS | complex reports, strong consistency | real-time apps, no server to manage |

Example: the same "all available listings with seller name" in each:
- Mongoose: `Listing.find({ status: "available" })`
- SQL: `SELECT l.*, u.name FROM listings l JOIN users u ON l.owner_id = u.id WHERE l.status = 'available';`
- Firebase: `getDocs(query(collection(db,"listings"), where("status","==","available")))`

## 7. Optional AI features
Add `GROQ_API_KEY` to `.env` to enable the AI listing helper and chat bot with Groq. Set `GROQ_MODEL=openai/gpt-oss-120b` to select the model. Create a key at https://console.groq.com/keys. Without a key, simple built-in replies are used. Check the connection at http://localhost:5000/api/ai/status.

## Common problems
- *"Could not connect to MongoDB"*: wrong `MONGO_URI`, wrong password, or Atlas IP not allowed (step 2.3).
- *"Backend not running"* in the browser: the server isn't started, so run `npm start`.

## 8. Admin console
- Admin = a user whose email is in `ADMIN_EMAILS` (.env) or whose `role` is `admin`. Admins see a **🛡️ Admin** tab (overview, users, listings, reports, danger zone) and land on it after login.
- `npm run reset -- --yes` clears the WHOLE database and creates one admin (first email in `ADMIN_EMAILS`, password from `ADMIN_PASSWORD` in .env, default `Admin@1234`).
- `npm run seed` also creates that admin, next to the demo users.
- Emails listed in `ADMIN_EMAILS` cannot be registered from the sign-up page (create them with reset/seed).

## 9. Meetup safety, listing life-cycle, alerts and chat
- **Meeting spots + Terms:** buyers pick a campus spot (edit `SPOTS` in `public/index.html`); `/terms` holds terms, safety tips and privacy; sign-up needs the checkbox.
- **Listing status:** owners use *Mark sold/donated*, *Reopen* and *Renew 60 days* in My listings. Listings expire after 60 days (`EXPIRY_DAYS` in `utils.js`) and disappear from Browse.
- **Alerts:** keywords in Profile -> new matching listings are emailed (`alerts.js`; needs SMTP in .env, otherwise printed in the terminal) and shown under Profile. Optional `APP_URL` in .env sets the link used in emails.
- **Chat:** every request has a Chat button (`routes/messages.js`, `models/Message.js`); unread counts show on the button.
