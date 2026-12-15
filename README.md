# Math Tug of War
Node.js + Express + MongoDB + Socket.IO. Requires Node 18+ and a running MongoDB.

    npm install
    cp .env.example .env   # optional; or export the variables
    npm start              # http://localhost:3000

On first start it seeds ~300 questions and an admin account (admin@mathtug.com / admin123 — change via ADMIN_EMAIL / ADMIN_PASSWORD).
Modes: vs Computer, Local 2-player, Online (create a room, share the 4-letter code). Win by pulling the rope 5 steps or by leading when the 60 s timer ends; each question has a 15 s limit.
