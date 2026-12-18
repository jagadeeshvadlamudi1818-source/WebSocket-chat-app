require("dotenv").config();
const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
const Database = require("better-sqlite3");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const db = new Database(path.join(__dirname, "chat.db"));

db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room TEXT NOT NULL,
    username TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )
`);

const insertMessage = db.prepare(`
  INSERT INTO messages (room, username, text)
  VALUES (?, ?, ?)
`);

const getRecentMessages = db.prepare(`
  SELECT id, room, username, text, created_at
  FROM messages
  WHERE room = ?
  ORDER BY id DESC
  LIMIT 50
`);

app.use(express.static(path.join(__dirname, "public")));

async function sendUsers(room) {
  const sockets = await io.in(room).fetchSockets();
  io.to(room).emit("users", sockets.map((s) => s.data.username));
}

io.on("connection", (socket) => {
  let recentTimes = [];

  socket.on("join", ({ username, room }) => {
    username = String(username || "").trim().slice(0, 20);
    room = String(room || "general").trim().slice(0, 30);
    if (!username) return;

    socket.data.username = username;
    socket.data.room = room;
    socket.join(room);

  
    const history = getRecentMessages.all(room).reverse();
    socket.emit("history", history);

    socket.to(room).emit("notice", `${username} joined`);
    sendUsers(room);
  });

  socket.on("chat", (text) => {
    const { username, room } = socket.data;
    if (!username || !room) return;

    text = String(text || "").trim();
    if (!text || text.length > 500) return;

    
    const now = Date.now();
    recentTimes = recentTimes.filter((t) => now - t < 10000);
    if (recentTimes.length >= 5) {
      return socket.emit("notice", "Slow down: max 5 messages per 10 seconds");
    }
    recentTimes.push(now);

    insertMessage.run(room, username, text); // save to chat.db
    io.to(room).emit("chat", { user: username, text, time: Date.now() });
  });

 
  socket.on("typing", () => {
    const { username, room } = socket.data;
    if (username && room) socket.to(room).emit("typing", username);
  });

  socket.on("disconnect", () => {
    const { username, room } = socket.data;
    if (username && room) {
      socket.to(room).emit("notice", `${username} left`);
      sendUsers(room);
    }
  });
});

server.listen(process.env.PORT || 3000, () => {
  console.log("Server running on http://localhost:3000");
});