const ROWS = 12;
const COLS = 6;
const COLORS = ['red', 'blue', 'green', 'yellow', 'purple'];
const GARBAGE_RATE = 70; // Points needed to send 1 garbage

class PuyoGame {
    constructor(config) {
        this.playerId = config.playerId;
        this.boardElement = document.getElementById(config.boardId);
        this.scoreElement = document.getElementById(config.scoreId);
        this.nextElement = document.getElementById(config.nextId);
        this.garbageElement = document.getElementById(config.garbageId);
        this.messageElement = document.getElementById(config.messageId);
        
        this.opponent = null; // Reference to other player instance
        this.controls = config.controls;
        
        this.board = [];
        this.score = 0;
        this.garbageQueue = 0; // Garbage waiting to fall
        this.pendingGarbageToSend = 0; // Garbage calculated from current chain
        
        this.isGameOver = false;
        this.isAnimating = false;
        this.activePuyo = null;
        this.nextColors = this.getRandomPair();
        
        this.dropInterval = 800;
        this.lastDropTime = 0;
    }

    setOpponent(opponentGame) {
        this.opponent = opponentGame;
    }

    init() {
        this.createBoard();
        this.resetGame();
    }

    resetGame() {
        this.board = [];
        this.score = 0;
        this.garbageQueue = 0;
        this.pendingGarbageToSend = 0;
        this.isGameOver = false;
        this.isAnimating = false;
        
        // Clear board data
        for (let r = 0; r < ROWS; r++) {
            const row = [];
            for (let c = 0; c < COLS; c++) {
                row.push(null);
            }
            this.board.push(row);
        }
        
        this.updateUI();
        this.messageElement.classList.add('hidden');
        this.nextColors = this.getRandomPair();
        this.spawnPuyo();
        this.lastDropTime = performance.now();
    }

    createBoard() {
        this.boardElement.innerHTML = '';
        this.board = [];
        // CSS grid handles layout, we just need cells
        // But we need to map DOM to data
        // For simply rendering, we just rebuild DOM every frame or update classes
        // Let's create static divs for cells
        for (let i = 0; i < ROWS * COLS; i++) {
            const cell = document.createElement('div');
            cell.classList.add('cell');
            this.boardElement.appendChild(cell);
        }
        
        // Data init
        for (let r = 0; r < ROWS; r++) {
            const row = [];
            for (let c = 0; c < COLS; c++) {
                row.push(null);
            }
            this.board.push(row);
        }
    }

    getRandomPair() {
        return [
            COLORS[Math.floor(Math.random() * COLORS.length)],
            COLORS[Math.floor(Math.random() * COLORS.length)]
        ];
    }

    spawnPuyo() {
        // First check if we need to drop garbage
        if (this.garbageQueue > 0) {
            this.dropGarbage();
        }

        // Check lose condition at spawn point
        if (this.board[0][2] || this.board[1][2]) {
            this.gameOver();
            return;
        }

        const colors = this.nextColors;
        this.activePuyo = {
            x: 2,
            y: 0,
            mainColor: colors[0],
            subColor: colors[1],
            rotation: 0 
        };
        
        this.nextColors = this.getRandomPair();
        this.updateUI();
    }

    dropGarbage() {
        // Drop up to one row of garbage (6) or remaining queue
        // Garbage drops from top into valid empty spots
        let amount = Math.min(this.garbageQueue, 30); // Cap per turn if needed, or drop all
        // Standard puyo rule: garbage falls in columns.
        // For simplicity: fill from top, random columns or even distribution?
        // Let's drop random columns for now or fill row 0 then push everything else? 
        // Real puyo drops garbage into empty spaces in columns.
        
        // Simple implementation: Drop onto top of random columns
        // This is tricky because we need to animate it ideally.
        // For now, we will just insert them at the top of available columns instantly (stacking on top)
        // If column full, it's lost (or game over? usually game over if can't spawn)
        
        // Simplified: Just add to top available slot in random cols
        // We will do this BEFORE spawning new puyo.
        
        const colsToDrop = [];
        for(let i=0; i<Math.min(amount, COLS * 4); i++) {
            colsToDrop.push(Math.floor(Math.random() * COLS));
        }

        colsToDrop.forEach(c => {
            // Find highest empty spot
            let r = 0;
            // If top is full, cannot drop here? Puyo usually indicates game over if 3rd col filled.
            // We just place it if empty
            if (this.board[0][c] === null) {
                // It will fall via gravity later if we set it at 0
                this.board[0][c] = 'garbage';
            }
        });
        
        this.garbageQueue = Math.max(0, this.garbageQueue - amount); // Reduce queue
        this.updateUI();
        
        // Apply gravity to let them settle
        this.applyGravity();
    }

    handleInput(key) {
        if (this.isGameOver || this.isAnimating || !this.activePuyo) return;

        if (key === this.controls.left) this.move(-1, 0);
        else if (key === this.controls.right) this.move(1, 0);
        else if (key === this.controls.down) this.move(0, 1);
        else if (key === this.controls.rotate) this.rotate();
        
        this.render();
    }

    // --- Core Logic (Duplicated from before but context aware) ---

    move(dx, dy) {
        if (!this.activePuyo) return;
        const { main, sub } = this.getPuyoPositions(this.activePuyo.x + dx, this.activePuyo.y + dy, this.activePuyo.rotation);
        if (this.isValidPosition(main) && this.isValidPosition(sub)) {
            this.activePuyo.x += dx;
            this.activePuyo.y += dy;
            return true;
        }
        return false;
    }

    rotate() {
        if (!this.activePuyo) return;
        const newRotation = (this.activePuyo.rotation + 1) % 4;
        const { main, sub } = this.getPuyoPositions(this.activePuyo.x, this.activePuyo.y, newRotation);
        
        if (this.isValidPosition(main) && this.isValidPosition(sub)) {
            this.activePuyo.rotation = newRotation;
        } else {
            // Wall kicks
            if (this.tryKick(main, sub, -1, 0, newRotation)) return;
            if (this.tryKick(main, sub, 1, 0, newRotation)) return;
            if (this.tryKick(main, sub, 0, -1, newRotation)) return; // Kick up (floor)
            // Double kick for edge cases
        }
    }

    tryKick(main, sub, dx, dy, newRot) {
        const m = {x: main.x + dx, y: main.y + dy};
        const s = {x: sub.x + dx, y: sub.y + dy};
        if (this.isValidPosition(m) && this.isValidPosition(s)) {
            this.activePuyo.x += dx;
            this.activePuyo.y += dy;
            this.activePuyo.rotation = newRot;
            return true;
        }
        return false;
    }

    getPuyoPositions(cx, cy, rotation) {
        let subX = cx;
        let subY = cy;
        switch(rotation) {
            case 0: subY -= 1; break; // Top
            case 1: subX += 1; break; // Right
            case 2: subY += 1; break; // Bottom
            case 3: subX -= 1; break; // Left
        }
        return { main: {x: cx, y: cy}, sub: {x: subX, y: subY} };
    }

    isValidPosition(pos) {
        return (
            pos.x >= 0 && pos.x < COLS &&
            pos.y >= 0 && pos.y < ROWS &&
            this.board[pos.y][pos.x] === null
        );
    }

    lockPuyo() {
        if (!this.activePuyo) return;
        const { main, sub } = this.getPuyoPositions(this.activePuyo.x, this.activePuyo.y, this.activePuyo.rotation);
        
        if (this.isValidRender(main)) this.board[main.y][main.x] = this.activePuyo.mainColor;
        if (this.isValidRender(sub)) this.board[sub.y][sub.x] = this.activePuyo.subColor;

        this.activePuyo = null;
        this.render();

        this.isAnimating = true;
        this.resolveChains().then(() => {
            this.isAnimating = false;
            if (!this.isGameOver) this.spawnPuyo();
        });
    }

    async resolveChains() {
        await new Promise(r => setTimeout(r, 100));
        
        let dropped = true;
        while(dropped) {
            dropped = this.applyGravity();
            if (dropped) {
                 this.render();
                 await new Promise(r => setTimeout(r, 200));
            }
        }

        let matches = this.findMatches();
        let chainCount = 0;
        let turnScore = 0;

        while (matches.length > 0) {
            chainCount++;
            
            // Calculate Score
            // Basic: Puyo * 10 * ChainPower
            const points = matches.length * 10 * Math.pow(2, chainCount - 1); // Exponential chain bonus
            turnScore += points;
            
            // Remove matches
            matches.forEach(({r, c}) => {
                this.board[r][c] = null;
                // Check neighbors for garbage to clear
                const dirs = [[0,1], [0,-1], [1,0], [-1,0]];
                dirs.forEach(([dr, dc]) => {
                    const nr = r+dr, nc = c+dc;
                    if(nr>=0 && nr<ROWS && nc>=0 && nc<COLS && this.board[nr][nc] === 'garbage') {
                        this.board[nr][nc] = null; // Clear adjacent garbage
                    }
                });
            });

            this.score += points;
            this.updateUI();
            this.render();
            await new Promise(r => setTimeout(r, 400));

            // Drop
            dropped = true;
            while(dropped) {
                dropped = this.applyGravity();
                if (dropped) {
                    this.render();
                    await new Promise(r => setTimeout(r, 200));
                }
            }
            matches = this.findMatches();
        }

        // Send garbage to opponent
        if (turnScore > 0 && this.opponent) {
            // Cancel out if opponent has garbage queued check not implemented (classic rule: offset)
            // Simple rule: Just send.
            // Offset logic:
            if (this.garbageQueue > 0) {
                // Reduce own garbage first
                const garbagePoints = Math.floor(turnScore / GARBAGE_RATE);
                if (garbagePoints >= this.garbageQueue) {
                    const remainder = garbagePoints - this.garbageQueue;
                    this.garbageQueue = 0;
                    this.opponent.receiveGarbage(remainder);
                } else {
                    this.garbageQueue -= garbagePoints;
                }
            } else {
                const garbageAmount = Math.floor(turnScore / GARBAGE_RATE);
                if (garbageAmount > 0) this.opponent.receiveGarbage(garbageAmount);
            }
            this.updateUI();
        }
    }

    receiveGarbage(amount) {
        this.garbageQueue += amount;
        this.updateUI();
    }

    applyGravity() {
        let moved = false;
        for (let c = 0; c < COLS; c++) {
            for (let r = ROWS - 2; r >= 0; r--) {
                if (this.board[r][c] !== null && this.board[r+1][c] === null) {
                    let targetRow = r;
                    while (targetRow + 1 < ROWS && this.board[targetRow + 1][c] === null) {
                        targetRow++;
                    }
                    this.board[targetRow][c] = this.board[r][c];
                    this.board[r][c] = null;
                    moved = true;
                }
            }
        }
        return moved;
    }

    findMatches() {
        const visited = Array(ROWS).fill().map(() => Array(COLS).fill(false));
        const matches = [];

        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                // Garbage does not match with anything
                if (this.board[r][c] && this.board[r][c] !== 'garbage' && !visited[r][c]) {
                    const color = this.board[r][c];
                    const group = [];
                    const queue = [{r, c}];
                    visited[r][c] = true;

                    while(queue.length > 0) {
                        const curr = queue.shift();
                        group.push(curr);

                        const dirs = [[0,1], [0,-1], [1,0], [-1,0]];
                        for (let [dr, dc] of dirs) {
                            const nr = curr.r + dr;
                            const nc = curr.c + dc;
                            if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && 
                                this.board[nr][nc] === color && !visited[nr][nc]) {
                                visited[nr][nc] = true;
                                queue.push({r: nr, c: nc});
                            }
                        }
                    }

                    if (group.length >= 4) {
                        matches.push(...group);
                    }
                }
            }
        }
        return matches;
    }

    updateUI() {
        this.scoreElement.innerText = this.score;
        this.garbageElement.innerText = this.garbageQueue;
        
        // Update Next
        this.nextElement.innerHTML = '';
        const p1 = document.createElement('div');
        p1.classList.add('puyo', this.nextColors[1]);
        const p2 = document.createElement('div');
        p2.classList.add('puyo', this.nextColors[0]);
        this.nextElement.appendChild(p1);
        this.nextElement.appendChild(p2);
    }

    render() {
        const cells = this.boardElement.children;
        // Reset cells (visually)
        for(let i=0; i<cells.length; i++) {
             cells[i].innerHTML = '';
             cells[i].className = 'cell';
        }

        // Static Board
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                if (this.board[r][c]) {
                    const idx = r * COLS + c;
                    const puyo = document.createElement('div');
                    puyo.classList.add('puyo', this.board[r][c]);
                    cells[idx].appendChild(puyo);
                }
            }
        }

        // Active Puyo
        if (this.activePuyo) {
            const { main, sub } = this.getPuyoPositions(this.activePuyo.x, this.activePuyo.y, this.activePuyo.rotation);
            [main, sub].forEach(p => {
                if (this.isValidRender(p)) {
                    const idx = p.y * COLS + p.x;
                    const puyoObj = document.createElement('div');
                    // Determine color based on main/sub
                    const color = (p === main) ? this.activePuyo.mainColor : this.activePuyo.subColor;
                    puyoObj.classList.add('puyo', color);
                    cells[idx].innerHTML = ''; 
                    cells[idx].appendChild(puyoObj);
                }
            });
        }
    }

    isValidRender(pos) {
        return pos.x >= 0 && pos.x < COLS && pos.y >= 0 && pos.y < ROWS;
    }

    tick(time) {
        if (this.isGameOver) return;
        
        const deltaTime = time - this.lastDropTime;
        if (deltaTime > this.dropInterval && !this.isAnimating) {
            if (!this.move(0, 1)) {
                this.lockPuyo();
            }
            this.lastDropTime = time;
            this.render();
        }
    }
    
    gameOver() {
        this.isGameOver = true;
        this.messageElement.classList.remove('hidden');
    }
}

// --- Main Init ---

const p1 = new PuyoGame({
    playerId: 1,
    boardId: 'p1-board', scoreId: 'p1-score', nextId: 'p1-next', garbageId: 'p1-garbage', messageId: 'p1-message',
    controls: { left: 'ArrowLeft', right: 'ArrowRight', down: 'ArrowDown', rotate: 'ArrowUp' }
});

const p2 = new PuyoGame({
    playerId: 2,
    boardId: 'p2-board', scoreId: 'p2-score', nextId: 'p2-next', garbageId: 'p2-garbage', messageId: 'p2-message',
    controls: { left: 'a', right: 'd', down: 's', rotate: 'w' }
});

let currentMode = null;
let gameRunning = false;
const startScreen = document.getElementById('start-screen');
const p2Area = document.getElementById('p2-area');
const vsDivider = document.querySelector('.vs-divider');

// Mode Selection
document.getElementById('solo-btn').addEventListener('click', () => startGame('solo'));
document.getElementById('versus-btn').addEventListener('click', () => startGame('versus'));

function startGame(mode) {
    currentMode = mode;
    startScreen.style.display = 'none';
    gameRunning = true;

    if (mode === 'solo') {
        p2Area.classList.add('hidden-mode');
        vsDivider.classList.add('hidden-mode');
        
        // Setup P1 only
        p1.setOpponent(null);
        p1.init();
        // Ensure P2 is stopped
        p2.isGameOver = true; 
    } else {
        p2Area.classList.remove('hidden-mode');
        vsDivider.classList.remove('hidden-mode');

        // Setup VS
        p1.setOpponent(p2);
        p2.setOpponent(p1);
        p1.init();
        p2.init();
    }
    
    if (!requestId) {
        requestId = requestAnimationFrame(gameLoop);
    }
}

// Global Input Handler
document.addEventListener('keydown', (e) => {
    if (!gameRunning) return;
    p1.handleInput(e.key);
    if (currentMode === 'versus') {
        p2.handleInput(e.key);
    }
});

let requestId = null;

// Global Loop
function gameLoop(time) {
    if (gameRunning) {
        p1.tick(time);
        if (currentMode === 'versus') {
            p2.tick(time);
        }
    }
    requestId = requestAnimationFrame(gameLoop);
}

document.getElementById('global-restart-btn').addEventListener('click', () => {
    if (!currentMode) return;
    
    p1.resetGame();
    if (currentMode === 'versus') {
        p2.resetGame();
    }
});

document.getElementById('back-to-title-btn').addEventListener('click', returnToTitle);

function returnToTitle() {
    gameRunning = false;
    currentMode = null;
    startScreen.style.display = 'flex';
    
    // Optional: Reset boards visually or just leave them until next start
    // Let's reset them to clean up
    p1.resetGame();
    p2.resetGame();
    // Stop any animation frame requests if needed (optional since gameRunning check handles it)
}
