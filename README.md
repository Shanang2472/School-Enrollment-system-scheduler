## Run Locally

**Prerequisites:** Node.js, PHP, and MySQL

1. Install dependencies with `npm install`.
2. Copy `.env.example` to a `.env.local` file outside the web document root and set
   `GEMINI_API_KEY` to your own key. With the default XAMPP setup, use
   `C:\xampp\.env.local` (one level above `htdocs`). The key is used by the PHP API
   and is not included in frontend builds.
3. Configure the MySQL database in `api/db.php` and start Apache/MySQL.
4. Run the frontend with `npm run dev`.
