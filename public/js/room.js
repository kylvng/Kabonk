const params = new URLSearchParams(window.location.search);
const playerName = (params.get("name") || "").trim().slice(0, 20);
const mode = params.get("mode");
const requestedGameMode = params.get("gameMode") || "word";
let roomCode = mode === "create" ? "" : (params.get("code") || "").trim().toUpperCase();

const room = document.getElementById("room");
const statusMessage = document.getElementById("status");
const inviteCode = document.getElementById("invite-code");
const circle = document.getElementById("circle");
const arrow = document.getElementById("arrow");
const chatMessages = document.getElementById("chat-messages");
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatSend = document.getElementById("chat-send");
const leaveButton = document.getElementById("leave-room");
const backHome = document.getElementById("back-home");
const copyLinkButton = document.getElementById("copy-link");
const startButton = document.getElementById("start-game");
const lobbyMessage = document.getElementById("lobby-message");
const promptText = document.getElementById("prompt");
const gameModeLabel = document.getElementById("game-mode-label");
const answerInput = document.getElementById("answer-input");
const attemptText = document.getElementById("attempt");
const lastResult = document.getElementById("last-result");
const bomb = document.getElementById("bomb");
const game = document.getElementById("game");
const winnerPopup = document.getElementById("winner-popup");
const winnerAvatar = document.getElementById("winner-avatar");
const winnerText = document.getElementById("winner-text");

// this HAS to match size in room.css
const CENTER = 250;       // middle of the "invisible" box
const RADIUS = 200;       // how far seats are from the bomb
const SEAT_WIDTH = 140;
const SEAT_HEIGHT = 100;

// what each word-rejected reason means, for the player
const REJECT_REASONS = {
    "missing-letters": "doesn't have the letters",
    "not-a-word": "not a word",
    "already-used": "already used",
    "just-the-prompt": "can't just use the prompt",
    "not-whole-number": "enter a whole number",
    "wrong-answer": "incorrect answer"
};

// remembers each player's seat element, so seats can slide
const seats = Object.create(null);

// finding where to "sit" relative to the amount of players in the game
function seatAngle(index, total) {
    // splits the circle (box) into equal pieces; starts at the top and goes clockwise
    return -90 + index * (360 / total);
}

function placeSeat(seat, index, total) {
    const angle = seatAngle(index, total);   // which direction from the bomb is this player sitting in
    const radians = angle * Math.PI / 180;   // convert angle into radians

    // cos gives how far left/right, sin gives how far up/down
    // calculate the point for the middle of the seat
    const x = CENTER + RADIUS * Math.cos(radians);
    const y = CENTER + RADIUS * Math.sin(radians);

    // places actual seat
    seat.style.left = (x - SEAT_WIDTH / 2) + "px";
    seat.style.top = (y - SEAT_HEIGHT / 2) + "px";
}

function fillHearts(line, hearts, id) {
    if (Object.keys(hearts).length === 0) {
        return ""; // lobby, no game yet
    }
    if (!(id in hearts)) {
        line.textContent = "watching";
        return; // joined mid-game
    }
    if (hearts[id] === 0) {
        line.textContent = "out";
        return;
    }

    for (let i = 0; i < hearts[id]; i++) {
        const heart = document.createElement("img");
        heart.src = "/images/heart.svg";
        heart.alt = "heart";
        heart.classList.add("heart");
        line.appendChild(heart);
    }
    

}

const AVATAR_COLORS = ["#ff6b3d", "#4a7dff", "#3ccf91", "#ffd23f", "#c86bff", "#ff5c7a"];
function avatarColor(name) {
    let total = 0;
    for (const letter of name) {
        total += letter.charCodeAt(0);
    }
    return AVATAR_COLORS[total % AVATAR_COLORS.length];
}

// draw players around the bomb
function drawPlayers(players, myId, hearts) {
    // remove seats of players who left
    for (const id in seats) {
        const stillHere = players.some((player) => player.id === id);
        if (!stillHere) {
            seats[id].remove();
            delete seats[id];
        }
    }

    // adds or moves a seat for every player 
    for (let i = 0; i < players.length; i++) {
        const player = players[i];

        // makes a new seat if this player doesn't have one yet
        if (!seats[player.id]) {
            const seat = document.createElement("div");
            seat.classList.add("seat");
            circle.appendChild(seat);
            seats[player.id] = seat;
        }

        const seat = seats[player.id];

        const avatar = document.createElement("div");
        avatar.classList.add("avatar");
        avatar.textContent = player.name[0].toUpperCase();
        avatar.style.backgroundColor = avatarColor(player.name);

        // name on top, hearts underneath
        const nameLine = document.createElement("div");
        nameLine.textContent = player.name;
        if (player.id === myId) {
            nameLine.textContent = player.name + " (you)";
            seat.classList.add("you");
        }

        const heartsLine = document.createElement("div");
        heartsLine.classList.add("hearts");
        fillHearts(heartsLine, hearts, player.id);
        seat.replaceChildren(avatar, nameLine, heartsLine);

        placeSeat(seat, i, players.length);
    }
}

// broken heart shakes and falls
function dropHeart(playerId) {
    const seat = seats[playerId];
    if (!seat) {
        return;
    }

    const brokenHeart = document.createElement("img");
    brokenHeart.src = "/images/brokenheart.svg";
    brokenHeart.alt = "";
    brokenHeart.classList.add("falling-heart");

    // place hearts under players name
    brokenHeart.style.left = (seat.offsetLeft + SEAT_WIDTH / 2 - 13) + "px";
    brokenHeart.style.top = (seat.offsetTop + 78) + "px";

    circle.appendChild(brokenHeart);

    // remove it once the animation is done
    setTimeout(() => {
        brokenHeart.remove();
    }, 1200);
}

function pointArrowAt(players, activeId) {
    const index = players.findIndex((player) => player.id === activeId);
    if (index === -1) {
        return; // player left the room
    }

    arrow.hidden = false;
    arrow.style.transform = "rotate(" + seatAngle(index, players.length) + "deg)";
}


// Each tab keeps its own player ID across navigation and refreshes.
function getPlayerId() {
    let id = sessionStorage.getItem("playerId");
    if (!id) {
        id = crypto.getRandomValues(new Uint32Array(4)).join("-");
        sessionStorage.setItem("playerId", id);
    }
    return id;
}

const canOpenRoom = playerName && (mode === "create" || (mode === "join" && roomCode));
const needsName = mode === "join" && roomCode && !playerName;

if (needsName) {
    const nameModal = document.getElementById("name-modal");
    const nameForm = document.getElementById("name-form");
    const nameInput = document.getElementById("name-input");
    const nameError = document.getElementById("name-error");

    nameInput.value = localStorage.getItem("playerName") || "";
    statusMessage.hidden = true;
    nameModal.hidden = false;
    nameInput.focus();

    // when the player submits the name pop-up, show an error if the name is empty or only spaces
    nameForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const name = nameInput.value.trim();

        if (name === "") {
            nameError.textContent = "Please enter a name";
            nameError.hidden = false;
            return;
        }

        localStorage.setItem("playerName", name);
        params.set("name", name);
        window.location.replace("?" + params);
    });
} else if (!canOpenRoom) {
    statusMessage.textContent = "Open a room from the Create Room or Join Room menu.";
} else {
    const socket = io();
    // use the saved player ID, so a refresh keeps you as the same player
    const playerId = getPlayerId();
    let leaving = false;
    let currentPlayers = [];        // Last list from room-update, same order as the seats
    let activeId = null;            // who has the bomb right now
    let countdown = null;           // setInterval id for the timer text
    let currentHearts = {};         // last hearts map from the server, {} in the lobby
    let currentPrompt = "";
    let lastLength = 0;
    let gameMode = "word";

    function stopCountdown() {
        clearInterval(countdown);
        countdown = null;

        circle.style.setProperty("--time-left", 0);
        circle.classList.remove("hurry");
        bomb.classList.remove("ticking");
    }

    function startCountdown(duration) {
        stopCountdown();
        const deadline = Date.now() + duration;

        circle.style.setProperty("--time-left", 1);
        bomb.classList.add("ticking");

        countdown = setInterval(() => {
            const left = Math.max(0, deadline - Date.now());

            const fraction = left / duration;
            circle.style.setProperty("--time-left", fraction);
            circle.classList.toggle("hurry", fraction < 0.3);
            if (left === 0) {
                clearInterval(countdown);
            }
        }, 100);
    }

    function nameOf(id) {
        const player = currentPlayers.find((p) => p.id === id);
        return player ? player.name : "Someone";
    }

    function showTiles(text) {
        attemptText.className = "";
        const word = text.toUpperCase();
        const prompt = currentPrompt.toUpperCase();
        const start = word.indexOf(prompt);

        attemptText.replaceChildren();

        for (let i = 0; i < word.length; i++) {
            const tile = document.createElement("span");
            tile.classList.add("tile");
            tile.textContent = word[i];

            // outline it if its part of the prompt
            if (start !== -1 && i >= start && i < start + prompt.length) {
                tile.classList.add("match");
            }

            // only pop letters that werent there before
            if (i >= lastLength) {
                tile.classList.add("new");
            }

            attemptText.appendChild(tile);
        }

        lastLength = word.length;
    }


    socket.on("connect", () => {
        if (leaving) return;
        if (roomCode) {
            socket.emit("join-room", { playerId, name: playerName, roomCode });
        } else {
            socket.emit("create-room", { playerId, name: playerName, gameMode: requestedGameMode });
        }
    });

    socket.on("room-update", ({ code, players, hostId, status, gameMode: roomGameMode = "word" }) => {
        if (leaving) return;
        gameMode = roomGameMode;
        gameModeLabel.textContent = gameMode === "math" ? "Math" : "Word Bomb";
        answerInput.inputMode = gameMode === "math" ? "numeric" : "text";
        answerInput.placeholder = gameMode === "math" ? "Type your answer" : "Type a word";
        answerInput.setAttribute("aria-label", gameMode === "math" ? "Your answer" : "Your word");
        if (!roomCode) {
            roomCode = code;
            params.set("mode", "join");
            params.set("code", code);
            window.history.replaceState(null, "", "?" + params);
        }

        inviteCode.textContent = code;
        currentPlayers = players;
        if (status === "lobby") {
            promptText.classList.add("waiting");
            currentHearts = {};
            attemptText.hidden = true;
            lastResult.hidden = true;
        }
        drawPlayers(players, playerId, currentHearts);

        if (status === "lobby") {
            attemptText.textContent = "";
            lastResult.textContent = "";
            activeId = null;
            stopCountdown();
            bomb.src = "/images/bomb.svg";
            answerInput.disabled = true;
            answerInput.value = "";
            promptText.textContent = "Waiting for the host to start";
            arrow.hidden = true;
        }
        else if (activeId) {
            pointArrowAt(players, activeId);
        }

        const isHost = hostId === playerId;
        startButton.hidden = !(isHost && status === "lobby");
        if (status === "playing") {
            lobbyMessage.textContent = ""; // game started, so old message is stale
        }

        statusMessage.hidden = true;
        backHome.hidden = true;
        chatInput.disabled = false;
        chatSend.disabled = false;
        room.hidden = false;
    });

    function showStatus(message) {
        statusMessage.textContent = message;
        statusMessage.hidden = false;
        backHome.hidden = false;
        chatInput.disabled = true;
        chatSend.disabled = true;
        room.hidden = true;
    }

    chatForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const text = chatInput.value.trim();
        if (!text || !socket.connected || chatInput.disabled || leaving) return;
        socket.emit("chat", { text });
        chatInput.value = "";
    });

    socket.on("chat", ({ user, text }) => {
        const item = document.createElement("li");
        const sender = document.createElement("strong");
        sender.textContent = user + ": ";
        item.append(sender, document.createTextNode(text));
        chatMessages.appendChild(item);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    });

    leaveButton.addEventListener("click", () => {
        leaving = true;
        leaveButton.disabled = true;
        chatInput.disabled = true;
        chatSend.disabled = true;

        function goHome() {
            socket.disconnect();
            window.location.assign("/");
        }

        if (socket.connected) {
            socket.timeout(3000).emit("leave-room", goHome);
        } else {
            goHome();
        }
    });

    // copy an invite link like /?room=ABCD so friends can join without typing the code
    copyLinkButton.addEventListener("click", () => {
        const link = window.location.origin + "/?room=" + roomCode;
        navigator.clipboard.writeText(link)
            .then(() => { copyLinkButton.textContent = "Copied!"; })
            .catch(() => { copyLinkButton.textContent = "Copy failed"; });

        setTimeout(() => {
            copyLinkButton.textContent = "Copy invite link";
        }, 2000);
    });

    startButton.addEventListener("click", () => {
        lobbyMessage.textContent = "";
        socket.emit("start-game");
    });

    answerInput.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || answerInput.disabled) {
            return;
        }
        socket.emit("submit-word", { word: answerInput.value });
    });

    answerInput.addEventListener("input", () => {
        if (answerInput.disabled) {
            return;
        }
        showTiles(answerInput.value);
        socket.emit("typing", { text: answerInput.value });
    });

    game.addEventListener("click", () => {
        if (!answerInput.disabled) {
            answerInput.focus();
        }
    });

    socket.on("start-error", ({ message }) => {
        lobbyMessage.textContent = message;
    })

    socket.on("turn-start", (turn) => {
        activeId = turn.activeId;
        attemptText.hidden = false;
        lastResult.hidden = false;
        currentPrompt = turn.prompt;
        lastLength = 0;
        promptText.textContent = turn.prompt.toUpperCase();
        promptText.classList.remove("waiting");
        pointArrowAt(currentPlayers, activeId);
        startCountdown(turn.duration);
        bomb.src = "/images/litbomb.svg";
        currentHearts = turn.hearts;
        drawPlayers(currentPlayers, playerId, currentHearts);

        const myTurn = activeId === playerId;
        answerInput.disabled = !myTurn;
        answerInput.value = "";

        if (myTurn) {
            answerInput.focus();
        }
    })

    socket.on("typing", (typed) => {
        if (typed.playerId !== activeId) {
            return;
        }

        showTiles(typed.text);
    })

    socket.on("word-accepted", (result) => {
        attemptText.className = "good";
        lastResult.className = "good";
        const action = gameMode === "math" ? " answered " : " played ";
        lastResult.textContent = nameOf(result.playerId) + action + result.word.toUpperCase();

        //clear word after it has been accepted
        setTimeout(() => {
            if (attemptText.className === "good") {
                attemptText.replaceChildren();
                attemptText.className = "";
            }
        }, 1000);
    });

    socket.on("bomb-exploded", (boom) => {
        currentHearts = boom.hearts;
        drawPlayers(currentPlayers, playerId, currentHearts);
        dropHeart(boom.playerId);
        lastResult.className = "boom";
        lastResult.textContent = nameOf(boom.playerId) + " lost a heart";
        attemptText.replaceChildren();
        attemptText.className = "";

        bomb.classList.remove("ticking");
        circle.classList.remove("hurry");
        bomb.classList.add("boom");
        setTimeout(() => {
            bomb.classList.remove("boom");
        }, 600);
    });

    socket.on("game-over", ({ winnerName }) => {
        winnerAvatar.textContent = winnerName[0].toUpperCase();
        winnerAvatar.style.backgroundColor = avatarColor(winnerName);
        winnerText.textContent = winnerName + " wins!";
        winnerPopup.hidden = false;
        
        setTimeout(() => {
            winnerPopup.hidden = true;
        }, 3000);
    });

    socket.on("word-rejected", (result) => {
        const why = REJECT_REASONS[result.reason] || result.reason;
        attemptText.className = "bad";
        lastResult.className = "bad";
        lastResult.textContent = result.word.toUpperCase() + ": " + why;

        if (result.playerId === playerId) {
            answerInput.select(); // highlight it so typing replaces it
        }
    });


    socket.on("join-error", ({ message }) => showStatus(message));
    socket.on("disconnect", () => showStatus("Reconnecting to the room..."));
    socket.on("connect_error", () => showStatus("Reconnecting to the room..."));

}
