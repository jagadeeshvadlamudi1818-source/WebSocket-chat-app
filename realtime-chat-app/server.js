require("dotenv").config();
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

async function sendUsers(room) {
  const sockets = await io.in(room).fetchSockets();
  io.to(room).emit("users", sockets.map((s) => s.data.username));
}

io.on("connection", (socket) => {
  socket.on("join", ({ username, room }) => {
    username = String(username || "").trim().slice(0, 20);
    room = String(room || "general").trim().slice(0, 30);
    if (!username) return;

    socket.data.username = username;
    socket.data.room = room;
    socket.join(room);

    socket.to(room).emit("notice", `${username} joined`);
    sendUsers(room);
  });

  socket.on("chat", (text) => {
    const { username, room } = socket.data;
    if (!username || !room) return;

    text = String(text || "").trim();
    if (!text || text.length > 500) return;

    io.to(room).emit("chat", { user: username, text, time: Date.now() });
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