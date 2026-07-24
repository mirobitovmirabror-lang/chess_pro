
        /**
         * =============================================================
         * ROYAL BOARD - Main Application
         * =============================================================
         * Architecture:
         *   - ThreeJS renderer with OrbitControls
         *   - Chess & Checkers game engines
         *   - UI management with glassmorphism
         *   - Animation system with smooth transitions
         *   - Settings & customization
         *   - Statistics tracking
         * =============================================================
         */

        // =============================================================
        // 1. UTILITY HELPERS
        // =============================================================
        const Utils = {
            clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
            lerp: (a, b, t) => a + (b - a) * t,
            random: (min, max) => Math.random() * (max - min) + min,
            randomInt: (min, max) => Math.floor(Utils.random(min, max + 1)),
            shuffle: (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Utils.randomInt(0, i);
                    [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; },
            sleep: (ms) => new Promise(r => setTimeout(r, ms)),
            uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        };

        // =============================================================
        // 2. SOUND SYSTEM (Web Audio)
        // =============================================================
        class SoundSystem {
            constructor() {
                this.enabled = true;
                this.volume = 0.8;
                this.ctx = null;
                this.sounds = {};
            }

            init() {
                try {
                    this.ctx = new(window.AudioContext || window.webkitAudioContext)();
                } catch (_) { this.enabled = false; }
                return this;
            }

            _play(freq, duration, type = 'sine', vol = 0.3) {
                if (!this.enabled || !this.ctx) return;
                try {
                    const osc = this.ctx.createOscillator();
                    const gain = this.ctx.createGain();
                    osc.type = type;
                    osc.frequency.value = freq;
                    gain.gain.setValueAtTime(vol * this.volume, this.ctx.currentTime);
                    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
                    osc.connect(gain);
                    gain.connect(this.ctx.destination);
                    osc.start();
                    osc.stop(this.ctx.currentTime + duration);
                } catch (_) {}
            }

            move() { this._play(400, 0.12, 'sine', 0.25); }
            capture() { this._play(600, 0.15, 'square', 0.2);
                setTimeout(() => this._play(300, 0.15, 'square', 0.15), 80); }
            victory() { this._play(523, 0.2, 'sine', 0.3);
                setTimeout(() => this._play(659, 0.2, 'sine', 0.3), 200);
                setTimeout(() => this._play(784, 0.3, 'sine', 0.3), 400); }
            click() { this._play(800, 0.06, 'sine', 0.15); }
            error() { this._play(200, 0.25, 'sawtooth', 0.15); }
            hint() { this._play(1000, 0.1, 'sine', 0.2);
                setTimeout(() => this._play(1200, 0.1, 'sine', 0.2), 120); }
        }

        // =============================================================
        // 3. STORAGE
        // =============================================================
        class Storage {
            static get(key, def) {
                try { const v = localStorage.getItem('rb_' + key); return v !== null ? JSON.parse(v) : def; } catch (_) { return def; }
            }
            static set(key, val) {
                try { localStorage.setItem('rb_' + key, JSON.stringify(val)); } catch (_) {}
            }
        }

        // =============================================================
        // 4. CHESS ENGINE (FIDE rules)
        // =============================================================
        class ChessEngine {
            constructor() {
                this.board = [];
                this.turn = 'white';
                this.moveHistory = [];
                this.undoStack = [];
                this.redoStack = [];
                this.selected = null;
                this.legalMoves = [];
                this.gameOver = false;
                this.winner = null;
                this.castling = { K: true, Q: true, k: true, q: true };
                this.enPassant = null;
                this.halfMoveClock = 0;
                this.fullMoveNumber = 1;
                this.promotionPending = null;
                this.init();
            }

            init() {
                const backRank = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
                this.board = [];
                for (let r = 0; r < 8; r++) {
                    this.board[r] = [];
                    for (let c = 0; c < 8; c++) {
                        let piece = null;
                        if (r === 0) piece = { type: backRank[c], color: 'black' };
                        else if (r === 1) piece = { type: 'pawn', color: 'black' };
                        else if (r === 6) piece = { type: 'pawn', color: 'white' };
                        else if (r === 7) piece = { type: backRank[c], color: 'white' };
                        this.board[r][c] = piece;
                    }
                }
                this.turn = 'white';
                this.moveHistory = [];
                this.undoStack = [];
                this.redoStack = [];
                this.selected = null;
                this.legalMoves = [];
                this.gameOver = false;
                this.winner = null;
                this.castling = { K: true, Q: true, k: true, q: true };
                this.enPassant = null;
                this.halfMoveClock = 0;
                this.fullMoveNumber = 1;
                this.promotionPending = null;
            }

            cloneBoard() {
                return this.board.map(row => row.map(p => p ? { ...p } : null));
            }

            findKing(color) {
                for (let r = 0; r < 8; r++)
                    for (let c = 0; c < 8; c++) {
                        const p = this.board[r][c];
                        if (p && p.type === 'king' && p.color === color) return [r, c];
                    }
                return null;
            }

            inBounds(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }

            isEnemy(r, c, color) {
                return this.inBounds(r, c) && this.board[r][c] && this.board[r][c].color !== color;
            }

            isFriend(r, c, color) {
                return this.inBounds(r, c) && this.board[r][c] && this.board[r][c].color === color;
            }

            generatePseudoLegalMoves(color) {
                const moves = [];
                const enemy = color === 'white' ? 'black' : 'white';
                for (let r = 0; r < 8; r++) {
                    for (let c = 0; c < 8; c++) {
                        const p = this.board[r][c];
                        if (!p || p.color !== color) continue;
                        const from = [r, c];
                        switch (p.type) {
                            case 'pawn': {
                                const dir = color === 'white' ? -1 : 1;
                                const startRow = color === 'white' ? 6 : 1;
                                // Forward
                                if (this.inBounds(r + dir, c) && !this.board[r + dir][c]) {
                                    moves.push({ from, to: [r + dir, c], promotion: (r + dir === 0 || r + dir === 7) });
                                    if (r === startRow && !this.board[r + 2 * dir][c]) {
                                        moves.push({ from, to: [r + 2 * dir, c] });
                                    }
                                }
                                // Captures
                                for (const dc of [-1, 1]) {
                                    const nr = r + dir,
                                        nc = c + dc;
                                    if (this.inBounds(nr, nc)) {
                                        if (this.isEnemy(nr, nc, color)) {
                                            moves.push({ from, to: [nr, nc], promotion: (nr === 0 || nr === 7) });
                                        }
                                        if (this.enPassant && nr === this.enPassant[0] && nc === this.enPassant[1]) {
                                            moves.push({ from, to: [nr, nc], enPassant: true });
                                        }
                                    }
                                }
                                break;
                            }
                            case 'knight': {
                                const knightMoves = [
                                    [-2, -1],
                                    [-2, 1],
                                    [-1, -2],
                                    [-1, 2],
                                    [1, -2],
                                    [1, 2],
                                    [2, -1],
                                    [2, 1]
                                ];
                                for (const [dr, dc] of knightMoves) {
                                    const nr = r + dr,
                                        nc = c + dc;
                                    if (this.inBounds(nr, nc) && !this.isFriend(nr, nc, color)) {
                                        moves.push({ from, to: [nr, nc] });
                                    }
                                }
                                break;
                            }
                            case 'bishop':
                            case 'rook':
                            case 'queen': {
                                const dirs = p.type === 'bishop' ? [
                                    [-1, -1],
                                    [-1, 1],
                                    [1, -1],
                                    [1, 1]
                                ] : p.type === 'rook' ? [
                                    [-1, 0],
                                    [1, 0],
                                    [0, -1],
                                    [0, 1]
                                ] : [
                                    [-1, -1],
                                    [-1, 1],
                                    [1, -1],
                                    [1, 1],
                                    [-1, 0],
                                    [1, 0],
                                    [0, -1],
                                    [0, 1]
                                ];
                                for (const [dr, dc] of dirs) {
                                    let nr = r + dr,
                                        nc = c + dc;
                                    while (this.inBounds(nr, nc)) {
                                        if (this.isFriend(nr, nc, color)) break;
                                        moves.push({ from, to: [nr, nc] });
                                        if (this.isEnemy(nr, nc, color)) break;
                                        nr += dr;
                                        nc += dc;
                                    }
                                }
                                break;
                            }
                            case 'king': {
                                const kingMoves = [
                                    [-1, -1],
                                    [-1, 0],
                                    [-1, 1],
                                    [0, -1],
                                    [0, 1],
                                    [1, -1],
                                    [1, 0],
                                    [1, 1]
                                ];
                                for (const [dr, dc] of kingMoves) {
                                    const nr = r + dr,
                                        nc = c + dc;
                                    if (this.inBounds(nr, nc) && !this.isFriend(nr, nc, color)) {
                                        moves.push({ from, to: [nr, nc] });
                                    }
                                }
                                // Castling
                                if (color === 'white' && this.castling.K && this.board[7][5] === null && this.board[7][6] ===
                                    null) {
                                    const rook = this.board[7][7];
                                    if (rook && rook.type === 'rook' && rook.color === 'white') {
                                        moves.push({ from: [7, 4], to: [7, 6], castling: 'K' });
                                    }
                                }
                                if (color === 'white' && this.castling.Q && this.board[7][1] === null && this.board[7][2] ===
                                    null && this.board[7][3] === null) {
                                    const rook = this.board[7][0];
                                    if (rook && rook.type === 'rook' && rook.color === 'white') {
                                        moves.push({ from: [7, 4], to: [7, 2], castling: 'Q' });
                                    }
                                }
                                if (color === 'black' && this.castling.k && this.board[0][5] === null && this.board[0][6] ===
                                    null) {
                                    const rook = this.board[0][7];
                                    if (rook && rook.type === 'rook' && rook.color === 'black') {
                                        moves.push({ from: [0, 4], to: [0, 6], castling: 'k' });
                                    }
                                }
                                if (color === 'black' && this.castling.q && this.board[0][1] === null && this.board[0][2] ===
                                    null && this.board[0][3] === null) {
                                    const rook = this.board[0][0];
                                    if (rook && rook.type === 'rook' && rook.color === 'black') {
                                        moves.push({ from: [0, 4], to: [0, 2], castling: 'q' });
                                    }
                                }
                                break;
                            }
                        }
                    }
                }
                return moves;
            }

            isInCheck(color) {
                const king = this.findKing(color);
                if (!king) return true;
                const enemy = color === 'white' ? 'black' : 'white';
                const enemyMoves = this.generatePseudoLegalMoves(enemy);
                for (const m of enemyMoves) {
                    if (m.to[0] === king[0] && m.to[1] === king[1]) return true;
                }
                return false;
            }

            makeMove(move) {
                const { from, to } = move;
                const [fr, fc] = from;
                const [tr, tc] = to;
                const piece = this.board[fr][fc];
                const captured = this.board[tr][tc];
                let enPassantCapture = null;
                let castlingRook = null;
                let castlingRookFrom = null;
                let castlingRookTo = null;

                // Store state for undo
                const state = {
                    board: this.cloneBoard(),
                    turn: this.turn,
                    castling: { ...this.castling },
                    enPassant: this.enPassant,
                    halfMoveClock: this.halfMoveClock,
                    fullMoveNumber: this.fullMoveNumber,
                    move: { ...move },
                    captured: captured,
                };

                // En passant
                if (move.enPassant) {
                    enPassantCapture = [fr, tc];
                    this.board[fr][tc] = null;
                }

                // Castling
                if (move.castling) {
                    if (move.castling === 'K') { castlingRook = [7, 7];
                        castlingRookFrom = [7, 7];
                        castlingRookTo = [7, 5]; } else if (move.castling === 'Q') { castlingRook = [7, 0];
                        castlingRookFrom = [7, 0];
                        castlingRookTo = [7, 3]; } else if (move.castling === 'k') { castlingRook = [0, 7];
                        castlingRookFrom = [0, 7];
                        castlingRookTo = [0, 5]; } else if (move.castling === 'q') { castlingRook = [0, 0];
                        castlingRookFrom = [0, 0];
                        castlingRookTo = [0, 3]; }
                }

                // Move piece
                this.board[tr][tc] = piece;
                this.board[fr][fc] = null;

                // Castling rook move
                if (castlingRook) {
                    const [rr, rc] = castlingRook;
                    const [rt, rtc] = castlingRookTo;
                    this.board[rt][rtc] = this.board[rr][rc];
                    this.board[rr][rc] = null;
                }

                // En passant flag
                if (piece.type === 'pawn' && Math.abs(tr - fr) === 2) {
                    this.enPassant = [(fr + tr) / 2, fc];
                } else {
                    this.enPassant = null;
                }

                // Castling rights
                if (piece.type === 'king') {
                    if (piece.color === 'white') { this.castling.K = false;
                        this.castling.Q = false; } else { this.castling.k = false;
                        this.castling.q = false; }
                }
                if (piece.type === 'rook') {
                    if (fr === 7 && fc === 7) this.castling.K = false;
                    if (fr === 7 && fc === 0) this.castling.Q = false;
                    if (fr === 0 && fc === 7) this.castling.k = false;
                    if (fr === 0 && fc === 0) this.castling.q = false;
                }
                if (captured && captured.type === 'rook') {
                    if (tr === 7 && tc === 7) this.castling.K = false;
                    if (tr === 7 && tc === 0) this.castling.Q = false;
                    if (tr === 0 && tc === 7) this.castling.k = false;
                    if (tr === 0 && tc === 0) this.castling.q = false;
                }

                // Half-move clock
                if (piece.type === 'pawn' || captured) {
                    this.halfMoveClock = 0;
                } else {
                    this.halfMoveClock++;
                }

                // Full move number
                if (this.turn === 'black') this.fullMoveNumber++;

                // Switch turn
                const prevTurn = this.turn;
                this.turn = this.turn === 'white' ? 'black' : 'white';

                // Check for promotion
                if (piece.type === 'pawn' && (tr === 0 || tr === 7)) {
                    this.promotionPending = { move, state, prevTurn };
                    return { promotion: true, state, move };
                }

                // Check game state
                const gameState = this.checkGameState();
                return { promotion: false, state, move, gameState, prevTurn };
            }

            checkGameState() {
                const color = this.turn;
                const moves = this.generatePseudoLegalMoves(color);
                const legal = moves.filter(m => {
                    const test = this.cloneBoard();
                    const oldBoard = this.board;
                    this.board = test;
                    const result = this.makeMove(m);
                    const inCheck = this.isInCheck(color);
                    this.board = oldBoard;
                    return !inCheck;
                });
                if (legal.length === 0) {
                    if (this.isInCheck(color)) {
                        this.gameOver = true;
                        this.winner = color === 'white' ? 'black' : 'white';
                        return { over: true, winner: this.winner, reason: 'checkmate' };
                    } else {
                        this.gameOver = true;
                        this.winner = null;
                        return { over: true, winner: null, reason: 'stalemate' };
                    }
                }
                if (this.halfMoveClock >= 100) {
                    this.gameOver = true;
                    this.winner = null;
                    return { over: true, winner: null, reason: 'draw' };
                }
                return { over: false };
            }

            getLegalMoves(color) {
                const pseudo = this.generatePseudoLegalMoves(color);
                return pseudo.filter(m => {
                    const test = this.cloneBoard();
                    const oldBoard = this.board;
                    this.board = test;
                    const result = this.makeMove(m);
                    const inCheck = this.isInCheck(color);
                    this.board = oldBoard;
                    return !inCheck;
                });
            }

            getMoveSAN(move) {
                const piece = this.board[move.from[0]][move.from[1]];
                if (!piece) return '?';
                let s = '';
                if (piece.type === 'pawn') {
                    if (move.captured || move.enPassant) s = String.fromCharCode(97 + move.from[1]) + 'x';
                } else {
                    s = piece.type === 'knight' ? 'N' :
                        piece.type === 'bishop' ? 'B' :
                        piece.type === 'rook' ? 'R' :
                        piece.type === 'queen' ? 'Q' : 'K';
                    if (move.captured) s += 'x';
                }
                s += String.fromCharCode(97 + move.to[1]) + (8 - move.to[0]);
                if (move.castling === 'K' || move.castling === 'k') s = 'O-O';
                if (move.castling === 'Q' || move.castling === 'q') s = 'O-O-O';
                if (move.promotion) s += '=Q';
                return s;
            }
        }

        // =============================================================
        // 5. CHECKERS ENGINE (International rules)
        // =============================================================
        class CheckersEngine {
            constructor() {
                this.board = [];
                this.turn = 'white';
                this.moveHistory = [];
                this.undoStack = [];
                this.redoStack = [];
                this.selected = null;
                this.legalMoves = [];
                this.gameOver = false;
                this.winner = null;
                this.mandatoryJumps = [];
                this.init();
            }

            init() {
                this.board = [];
                for (let r = 0; r < 8; r++) {
                    this.board[r] = [];
                    for (let c = 0; c < 8; c++) {
                        let piece = null;
                        if ((r + c) % 2 === 1) {
                            if (r < 3) piece = { type: 'man', color: 'black' };
                            else if (r > 4) piece = { type: 'man', color: 'white' };
                        }
                        this.board[r][c] = piece;
                    }
                }
                this.turn = 'white';
                this.moveHistory = [];
                this.undoStack = [];
                this.redoStack = [];
                this.selected = null;
                this.legalMoves = [];
                this.gameOver = false;
                this.winner = null;
                this.mandatoryJumps = [];
            }

            cloneBoard() {
                return this.board.map(row => row.map(p => p ? { ...p } : null));
            }

            inBounds(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }

            isEnemy(r, c, color) {
                return this.inBounds(r, c) && this.board[r][c] && this.board[r][c].color !== color;
            }

            isFriend(r, c, color) {
                return this.inBounds(r, c) && this.board[r][c] && this.board[r][c].color === color;
            }

            getLegalMoves(color) {
                const moves = [];
                const jumps = [];
                for (let r = 0; r < 8; r++) {
                    for (let c = 0; c < 8; c++) {
                        const p = this.board[r][c];
                        if (!p || p.color !== color) continue;
                        const isKing = p.type === 'king';
                        const dirs = isKing ? [
                            [-1, -1],
                            [-1, 1],
                            [1, -1],
                            [1, 1]
                        ] : color === 'white' ? [
                            [-1, -1],
                            [-1, 1]
                        ] : [
                            [1, -1],
                            [1, 1]
                        ];
                        for (const [dr, dc] of dirs) {
                            const nr = r + dr,
                                nc = c + dc;
                            if (!this.inBounds(nr, nc)) continue;
                            if (!this.board[nr][nc]) {
                                moves.push({ from: [r, c], to: [nr, nc] });
                            } else if (this.isEnemy(nr, nc, color)) {
                                const jr = r + 2 * dr,
                                    jc = c + 2 * dc;
                                if (this.inBounds(jr, jc) && !this.board[jr][jc]) {
                                    const jump = { from: [r, c], to: [jr, jc], captured: [nr, nc] };
                                    jumps.push(jump);
                                    // Check for multi-jump
                                    const seq = this._findMultiJumps(jr, jc, color, [jump]);
                                    if (seq.length > 1) {
                                        // Replace with multi-jump sequences
                                    }
                                }
                            }
                        }
                    }
                }
                // Mandatory jumps
                if (jumps.length > 0) {
                    // Find longest jump sequences
                    const sequences = this._findAllJumpSequences(color);
                    if (sequences.length > 0) {
                        // Return the longest sequences
                        const maxLen = Math.max(...sequences.map(s => s.length));
                        return sequences.filter(s => s.length === maxLen).flat();
                    }
                    return jumps;
                }
                return moves;
            }

            _findMultiJumps(r, c, color, path) {
                const p = this.board[r][c];
                if (!p) return path;
                const isKing = p.type === 'king';
                const dirs = isKing ? [
                    [-1, -1],
                    [-1, 1],
                    [1, -1],
                    [1, 1]
                ] : color === 'white' ? [
                    [-1, -1],
                    [-1, 1]
                ] : [
                    [1, -1],
                    [1, 1]
                ];
                let best = path;
                for (const [dr, dc] of dirs) {
                    const nr = r + dr,
                        nc = c + dc;
                    if (!this.inBounds(nr, nc)) continue;
                    if (this.isEnemy(nr, nc, color)) {
                        const jr = r + 2 * dr,
                            jc = c + 2 * dc;
                        if (this.inBounds(jr, jc) && !this.board[jr][jc]) {
                            const already = path.some(m => m.to[0] === jr && m.to[1] === jc);
                            if (!already) {
                                const newPath = [...path, { from: [r, c], to: [jr, jc], captured: [nr, nc] }];
                                const sub = this._findMultiJumps(jr, jc, color, newPath);
                                if (sub.length > best.length) best = sub;
                            }
                        }
                    }
                }
                return best;
            }

            _findAllJumpSequences(color) {
                const all = [];
                for (let r = 0; r < 8; r++) {
                    for (let c = 0; c < 8; c++) {
                        const p = this.board[r][c];
                        if (!p || p.color !== color) continue;
                        const seq = this._findMultiJumps(r, c, color, []);
                        if (seq.length > 1) all.push(seq);
                    }
                }
                return all;
            }

            makeMove(move) {
                const { from, to } = move;
                const [fr, fc] = from;
                const [tr, tc] = to;
                const piece = this.board[fr][fc];
                const captured = move.captured ? this.board[move.captured[0]][move.captured[1]] : null;

                const state = {
                    board: this.cloneBoard(),
                    turn: this.turn,
                    move: { ...move },
                    captured: captured,
                };

                // Move piece
                this.board[tr][tc] = piece;
                this.board[fr][fc] = null;

                // Capture
                if (move.captured) {
                    this.board[move.captured[0]][move.captured[1]] = null;
                }

                // King promotion
                if (piece.type === 'man') {
                    if (piece.color === 'white' && tr === 0) this.board[tr][tc].type = 'king';
                    if (piece.color === 'black' && tr === 7) this.board[tr][tc].type = 'king';
                }

                // Switch turn
                const prevTurn = this.turn;
                this.turn = this.turn === 'white' ? 'black' : 'white';

                // Check game state
                const gameState = this.checkGameState();
                return { state, move, gameState, prevTurn };
            }

            checkGameState() {
                const color = this.turn;
                const moves = this.getLegalMoves(color);
                if (moves.length === 0) {
                    this.gameOver = true;
                    this.winner = color === 'white' ? 'black' : 'white';
                    return { over: true, winner: this.winner, reason: 'no moves' };
                }
                // Check if all pieces of one color are captured
                let whiteCount = 0,
                    blackCount = 0;
                for (let r = 0; r < 8; r++)
                    for (let c = 0; c < 8; c++) {
                        const p = this.board[r][c];
                        if (p) {
                            if (p.color === 'white') whiteCount++;
                            else blackCount++;
                        }
                    }
                if (whiteCount === 0) { this.gameOver = true;
                    this.winner = 'black'; return { over: true, winner: 'black', reason: 'all captured' }; }
                if (blackCount === 0) { this.gameOver = true;
                    this.winner = 'white'; return { over: true, winner: 'white', reason: 'all captured' }; }
                return { over: false };
            }
        }

        // =============================================================
        // 6. THREE.JS 3D RENDERER
        // =============================================================
        class GameRenderer {
            constructor(container) {
                this.container = container;
                this.scene = null;
                this.camera = null;
                this.renderer = null;
                this.controls = null;
                this.boardGroup = null;
                this.pieces = [];
                this.squares = [];
                this.animating = false;
                this.animationQueue = [];
                this.boardColors = ['#d4a574', '#8B6B4D'];
                this.pieceColor = '#f0f0f0';
                this.pieceStyle = 'classic';
                this.boardStyle = 'classic';
                this.glowEnabled = false;
                this.reflectionEnabled = true;
                this.outlineEnabled = false;
                this.opacity = 1.0;
                this.graphicsQuality = 'high';
                this.selectedSquare = null;
                this.highlightedSquares = [];
                this.moveHistory3D = [];
                this.clock = 0;
                this.isReady = false;

                this.init();
            }

            init() {
                const container = this.container;
                const w = container.clientWidth || window.innerWidth;
                const h = container.clientHeight || window.innerHeight;

                this.scene = new THREE.Scene();
                this.scene.background = new THREE.Color(0x0a0a12);
                this.scene.fog = new THREE.Fog(0x0a0a12, 15, 30);

                // Camera
                this.camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100);
                this.camera.position.set(7, 6, 9);
                this.camera.lookAt(0, 0, 0);

                // Renderer
                this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
                this.renderer.setSize(w, h);
                this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
                this.renderer.shadowMap.enabled = true;
                this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
                this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
                this.renderer.toneMappingExposure = 1.2;
                container.appendChild(this.renderer.domElement);

                // Controls
                this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
                this.controls.enableDamping = true;
                this.controls.dampingFactor = 0.08;
                this.controls.maxPolarAngle = Math.PI / 2.1;
                this.controls.minDistance = 3;
                this.controls.maxDistance = 18;
                this.controls.target.set(0, 0, 0);
                this.controls.update();

                // Lights
                this.setupLights();

                // Build board
                this.buildBoard();

                // Ambient background
                this.buildBackground();

                this.isReady = true;
                this.animate();
                this.setupResize();
            }

            setupLights() {
                const ambient = new THREE.AmbientLight(0x404060, 0.5);
                this.scene.add(ambient);

                const mainLight = new THREE.DirectionalLight(0xffeedd, 1.2);
                mainLight.position.set(8, 12, 6);
                mainLight.castShadow = true;
                mainLight.shadow.mapSize.width = 2048;
                mainLight.shadow.mapSize.height = 2048;
                mainLight.shadow.camera.near = 0.5;
                mainLight.shadow.camera.far = 30;
                mainLight.shadow.camera.left = -12;
                mainLight.shadow.camera.right = 12;
                mainLight.shadow.camera.top = 12;
                mainLight.shadow.camera.bottom = -12;
                this.scene.add(mainLight);

                const fillLight = new THREE.DirectionalLight(0x8888ff, 0.3);
                fillLight.position.set(-6, 4, -8);
                this.scene.add(fillLight);

                const rimLight = new THREE.DirectionalLight(0xffffff, 0.2);
                rimLight.position.set(0, -4, 10);
                this.scene.add(rimLight);

                const hemi = new THREE.HemisphereLight(0x4466ff, 0x442200, 0.4);
                this.scene.add(hemi);

                this.mainLight = mainLight;
            }

            buildBackground() {
                // Simple animated background with gradient particles
                const geo = new THREE.BufferGeometry();
                const count = 800;
                const pos = new Float32Array(count * 3);
                for (let i = 0; i < count * 3; i++) {
                    pos[i] = (Math.random() - 0.5) * 60;
                }
                geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
                const mat = new THREE.PointsMaterial({
                    color: 0x6c5ce7,
                    size: 0.08,
                    transparent: true,
                    opacity: 0.3,
                    blending: THREE.AdditiveBlending,
                });
                const points = new THREE.Points(geo, mat);
                points.position.y = -2;
                this.scene.add(points);
                this.backgroundParticles = points;
            }

            buildBoard() {
                if (this.boardGroup) {
                    this.scene.remove(this.boardGroup);
                    this.boardGroup = null;
                }
                this.boardGroup = new THREE.Group();
                this.squares = [];
                this.pieces = [];

                const size = 0.9;
                const gap = 0.02;
                const boardSize = 8;

                // Board base
                const baseGeo = new THREE.BoxGeometry(boardSize + 0.6, 0.15, boardSize + 0.6);
                const baseMat = new THREE.MeshStandardMaterial({
                    color: 0x1a1a2e,
                    roughness: 0.7,
                    metalness: 0.1,
                });
                const base = new THREE.Mesh(baseGeo, baseMat);
                base.position.set(0, -0.08, 0);
                base.receiveShadow = true;
                base.castShadow = true;
                this.boardGroup.add(base);

                // Border frame
                const frameMat = new THREE.MeshStandardMaterial({
                    color: 0x2d2d44,
                    roughness: 0.5,
                    metalness: 0.3,
                });
                for (let i = 0; i < 4; i++) {
                    const fGeo = new THREE.BoxGeometry(boardSize + 0.6, 0.05, 0.12);
                    const f = new THREE.Mesh(fGeo, frameMat);
                    f.position.set(0, 0.08, (i < 2 ? -1 : 1) * (boardSize / 2 + 0.3));
                    if (i >= 2) f.position.z = -f.position.z;
                    this.boardGroup.add(f);
                    const f2 = new THREE.Mesh(
                        new THREE.BoxGeometry(0.12, 0.05, boardSize + 0.6),
                        frameMat
                    );
                    f2.position.set((i < 2 ? -1 : 1) * (boardSize / 2 + 0.3), 0.08, 0);
                    if (i >= 2) f2.position.x = -f2.position.x;
                    this.boardGroup.add(f2);
                }

                // Squares
                const colors = this.boardColors;
                for (let r = 0; r < 8; r++) {
                    for (let c = 0; c < 8; c++) {
                        const isDark = (r + c) % 2 === 1;
                        const color = isDark ? colors[1] : colors[0];
                        const sqGeo = new THREE.BoxGeometry(size - gap, 0.04, size - gap);
                        const sqMat = new THREE.MeshStandardMaterial({
                            color: color,
                            roughness: isDark ? 0.6 : 0.4,
                            metalness: isDark ? 0.1 : 0.2,
                        });
                        const sq = new THREE.Mesh(sqGeo, sqMat);
                        const x = c - 3.5;
                        const z = r - 3.5;
                        sq.position.set(x, 0.08, z);
                        sq.receiveShadow = true;
                        sq.castShadow = true;
                        sq.userData = { row: r, col: c, isDark };
                        this.boardGroup.add(sq);
                        this.squares.push(sq);
                    }
                }

                this.scene.add(this.boardGroup);

                // Place initial pieces
                this.placePieces();
            }

            placePieces() {
                // Clear old pieces
                for (const p of this.pieces) {
                    if (p.parent) p.parent.remove(p);
                }
                this.pieces = [];

                // Pieces will be placed by the game engine state
            }

            updatePiecesFromState(gameState, gameType) {
                // Remove old pieces
                for (const p of this.pieces) {
                    if (p.parent) p.parent.remove(p);
                }
                this.pieces = [];

                const board = gameState.board;
                for (let r = 0; r < 8; r++) {
                    for (let c = 0; c < 8; c++) {
                        const piece = board[r][c];
                        if (!piece) continue;
                        const isWhite = piece.color === 'white';
                        const isKing = piece.type === 'king';
                        const isCheckers = gameType === 'checkers';
                        const pieceType = isCheckers ? 'checker' : piece.type;

                        const mesh = this.createPieceMesh(pieceType, isWhite, isKing, isCheckers);
                        const x = c - 3.5;
                        const z = r - 3.5;
                        mesh.position.set(x, 0.2, z);
                        mesh.userData = { row: r, col: c, piece: piece };
                        this.boardGroup.add(mesh);
                        this.pieces.push(mesh);
                    }
                }
            }

            createPieceMesh(type, isWhite, isKing, isCheckers) {
                const color = isWhite ? '#f0f0f0' : '#1a1a2e';
                const mat = new THREE.MeshStandardMaterial({
                    color: color,
                    roughness: 0.3,
                    metalness: 0.6,
                    envMapIntensity: this.reflectionEnabled ? 1.0 : 0.1,
                    transparent: this.opacity < 1,
                    opacity: this.opacity,
                });

                let mesh;

                if (isCheckers) {
                    // Checker piece: flat cylinder with optional crown
                    const geo = new THREE.CylinderGeometry(0.35, 0.35, 0.18, 24);
                    mesh = new THREE.Mesh(geo, mat);
                    mesh.position.y = 0.09;
                    mesh.castShadow = true;
                    mesh.receiveShadow = true;

                    if (isKing) {
                        const crownGeo = new THREE.CylinderGeometry(0.2, 0.25, 0.08, 8);
                        const crownMat = new THREE.MeshStandardMaterial({
                            color: isWhite ? '#ffd700' : '#ffd700',
                            roughness: 0.3,
                            metalness: 0.8,
                        });
                        const crown = new THREE.Mesh(crownGeo, crownMat);
                        crown.position.y = 0.13;
                        mesh.add(crown);
                    }
                } else {
                    // Chess piece
                    const isPawn = type === 'pawn';
                    const isKnight = type === 'knight';
                    const isBishop = type === 'bishop';
                    const isRook = type === 'rook';
                    const isQueen = type === 'queen';
                    const isKingPiece = type === 'king';

                    let geo;
                    if (isPawn) {
                        geo = new THREE.CylinderGeometry(0.22, 0.28, 0.32, 16);
                        const sphere = new THREE.SphereGeometry(0.16, 12, 12);
                        const g = new THREE.BufferGeometry();
                        // Combine
                        const temp = new THREE.Mesh(geo);
                        temp.updateMatrix();
                        const temp2 = new THREE.Mesh(sphere);
                        temp2.position.y = 0.26;
                        temp2.updateMatrix();
                        geo = new THREE.BufferGeometry();
                        // Simplified: use just cylinder with sphere on top
                        const merged = new THREE.Group();
                        const cyl = new THREE.Mesh(geo, mat);
                        cyl.position.y = 0.16;
                        const s = new THREE.Mesh(sphere, mat);
                        s.position.y = 0.34;
                        merged.add(cyl);
                        merged.add(s);
                        mesh = merged;
                        // Apply material to all children
                        mesh.children.forEach(ch => { ch.material = mat.clone();
                            ch.castShadow = true;
                            ch.receiveShadow = true; });
                    } else if (isKnight) {
                        const body = new THREE.CylinderGeometry(0.25, 0.3, 0.3, 12);
                        const head = new THREE.SphereGeometry(0.15, 8, 8);
                        const g = new THREE.Group();
                        const b = new THREE.Mesh(body, mat);
                        b.position.y = 0.15;
                        g.add(b);
                        const h = new THREE.Mesh(head, mat);
                        h.position.set(0.12, 0.35, 0);
                        h.scale.set(1, 0.7, 1);
                        g.add(h);
                        const ear = new THREE.ConeGeometry(0.06, 0.1, 6);
                        const e = new THREE.Mesh(ear, mat);
                        e.position.set(0.18, 0.4, 0.05);
                        e.rotation.z = 0.3;
                        g.add(e);
                        mesh = g;
                        mesh.children.forEach(ch => { ch.material = mat.clone();
                            ch.castShadow = true;
                            ch.receiveShadow = true; });
                    } else if (isBishop) {
                        const body = new THREE.CylinderGeometry(0.2, 0.28, 0.35, 12);
                        const head = new THREE.SphereGeometry(0.12, 8, 8);
                        const g = new THREE.Group();
                        const b = new THREE.Mesh(body, mat);
                        b.position.y = 0.175;
                        g.add(b);
                        const h = new THREE.Mesh(head, mat);
                        h.position.y = 0.38;
                        h.scale.y = 1.2;
                        g.add(h);
                        const slash = new THREE.ConeGeometry(0.04, 0.12, 4);
                        const sl = new THREE.Mesh(slash, mat);
                        sl.position.set(0, 0.44, 0);
                        g.add(sl);
                        mesh = g;
                        mesh.children.forEach(ch => { ch.material = mat.clone();
                            ch.castShadow = true;
                            ch.receiveShadow = true; });
                    } else if (isRook) {
                        const body = new THREE.CylinderGeometry(0.25, 0.32, 0.35, 12);
                        const top = new THREE.CylinderGeometry(0.2, 0.25, 0.08, 12);
                        const g = new THREE.Group();
                        const b = new THREE.Mesh(body, mat);
                        b.position.y = 0.175;
                        g.add(b);
                        const t = new THREE.Mesh(top, mat);
                        t.position.y = 0.355;
                        g.add(t);
                        // Battlements
                        for (let i = 0; i < 4; i++) {
                            const angle = (i / 4) * Math.PI * 2;
                            const batt = new THREE.BoxGeometry(0.05, 0.08, 0.05);
                            const bm = new THREE.Mesh(batt, mat);
                            bm.position.set(Math.cos(angle) * 0.22, 0.4, Math.sin(angle) * 0.22);
                            g.add(bm);
                        }
                        mesh = g;
                        mesh.children.forEach(ch => { ch.material = mat.clone();
                            ch.castShadow = true;
                            ch.receiveShadow = true; });
                    } else if (isQueen) {
                        const body = new THREE.CylinderGeometry(0.28, 0.35, 0.3, 12);
                        const crown = new THREE.CylinderGeometry(0.2, 0.28, 0.12, 8);
                        const g = new THREE.Group();
                        const b = new THREE.Mesh(body, mat);
                        b.position.y = 0.15;
                        g.add(b);
                        const c = new THREE.Mesh(crown, mat);
                        c.position.y = 0.31;
                        g.add(c);
                        // Spikes
                        for (let i = 0; i < 8; i++) {
                            const angle = (i / 8) * Math.PI * 2;
                            const spike = new THREE.ConeGeometry(0.03, 0.1, 4);
                            const sm = new THREE.Mesh(spike, mat);
                            sm.position.set(Math.cos(angle) * 0.22, 0.38, Math.sin(angle) * 0.22);
                            sm.rotation.x = Math.sin(angle) * 0.2;
                            sm.rotation.z = -Math.cos(angle) * 0.2;
                            g.add(sm);
                        }
                        const ball = new THREE.SphereGeometry(0.06, 6, 6);
                        const bm = new THREE.Mesh(ball, mat);
                        bm.position.y = 0.4;
                        g.add(bm);
                        mesh = g;
                        mesh.children.forEach(ch => { ch.material = mat.clone();
                            ch.castShadow = true;
                            ch.receiveShadow = true; });
                    } else { // King
                        const body = new THREE.CylinderGeometry(0.3, 0.38, 0.32, 12);
                        const crown = new THREE.CylinderGeometry(0.22, 0.3, 0.1, 8);
                        const g = new THREE.Group();
                        const b = new THREE.Mesh(body, mat);
                        b.position.y = 0.16;
                        g.add(b);
                        const c = new THREE.Mesh(crown, mat);
                        c.position.y = 0.32;
                        g.add(c);
                        // Cross
                        const cross = new THREE.Group();
                        const bar1 = new THREE.BoxGeometry(0.04, 0.14, 0.04);
                        const bm1 = new THREE.Mesh(bar1, mat);
                        bm1.position.y = 0.07;
                        cross.add(bm1);
                        const bar2 = new THREE.BoxGeometry(0.1, 0.04, 0.04);
                        const bm2 = new THREE.Mesh(bar2, mat);
                        bm2.position.y = 0.1;
                        cross.add(bm2);
                        cross.position.y = 0.4;
                        g.add(cross);
                        // Spikes
                        for (let i = 0; i < 4; i++) {
                            const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
                            const spike = new THREE.ConeGeometry(0.025, 0.08, 4);
                            const sm = new THREE.Mesh(spike, mat);
                            sm.position.set(Math.cos(angle) * 0.26, 0.37, Math.sin(angle) * 0.26);
                            g.add(sm);
                        }
                        mesh = g;
                        mesh.children.forEach(ch => { ch.material = mat.clone();
                            ch.castShadow = true;
                            ch.receiveShadow = true; });
                    }

                    // If mesh is a group, we already set materials above
                    if (!(mesh instanceof THREE.Group)) {
                        mesh.material = mat;
                        mesh.castShadow = true;
                        mesh.receiveShadow = true;
                    }
                }

                // Glow effect
                if (this.glowEnabled) {
                    const glowMat = new THREE.MeshStandardMaterial({
                        color: isWhite ? 0x8888ff : 0xff6666,
                        emissive: isWhite ? 0x4444ff : 0xff4444,
                        emissiveIntensity: 0.3,
                        transparent: true,
                        opacity: 0.3,
                    });
                    // Add glow ring around base
                    const ring = new THREE.Mesh(
                        new THREE.RingGeometry(0.3, 0.45, 24),
                        glowMat
                    );
                    ring.rotation.x = -Math.PI / 2;
                    ring.position.y = 0.01;
                    mesh.add(ring);
                }

                // Outline
                if (this.outlineEnabled) {
                    // Simple outline via slightly larger transparent mesh behind
                    const outlineMat = new THREE.MeshStandardMaterial({
                        color: 0xffffff,
                        transparent: true,
                        opacity: 0.1,
                        side: THREE.BackSide,
                    });
                    const outline = new THREE.Mesh(
                        new THREE.SphereGeometry(0.4, 12, 12),
                        outlineMat
                    );
                    outline.scale.set(1, 1.2, 1);
                    mesh.add(outline);
                }

                return mesh;
            }

            animatePieceMove(fromRow, fromCol, toRow, toCol, callback) {
                // Find the piece at from position
                let pieceMesh = null;
                for (const p of this.pieces) {
                    if (p.userData.row === fromRow && p.userData.col === fromCol) {
                        pieceMesh = p;
                        break;
                    }
                }
                if (!pieceMesh) { if (callback) callback(); return; }

                const targetX = toCol - 3.5;
                const targetZ = toRow - 3.5;
                const startX = pieceMesh.position.x;
                const startZ = pieceMesh.position.z;
                const startY = pieceMesh.position.y;
                const duration = 300 / (parseFloat(Storage.get('animSpeed', 1)) || 1);
                const startTime = performance.now();

                // Lift animation
                const liftHeight = 0.4;

                const animate = (time) => {
                    const t = Math.min((time - startTime) / duration, 1);
                    const eased = 1 - Math.pow(1 - t, 3); // easeOutCubic

                    pieceMesh.position.x = startX + (targetX - startX) * eased;
                    pieceMesh.position.z = startZ + (targetZ - startZ) * eased;
                    pieceMesh.position.y = startY + liftHeight * Math.sin(eased * Math.PI);

                    // Slight rotation
                    pieceMesh.rotation.y += 0.02;

                    if (t < 1) {
                        requestAnimationFrame(animate);
                    } else {
                        pieceMesh.position.x = targetX;
                        pieceMesh.position.z = targetZ;
                        pieceMesh.position.y = startY;
                        pieceMesh.userData.row = toRow;
                        pieceMesh.userData.col = toCol;
                        if (callback) callback();
                    }
                };
                requestAnimationFrame(animate);
            }

            highlightSquares(squares) {
                // Clear previous highlights
                for (const sq of this.squares) {
                    if (sq.material._origColor) {
                        sq.material.color.set(sq.material._origColor);
                        sq.material._origColor = null;
                    }
                }

                for (const [r, c] of squares) {
                    const idx = r * 8 + c;
                    if (idx < this.squares.length) {
                        const sq = this.squares[idx];
                        if (!sq.material._origColor) {
                            sq.material._origColor = sq.material.color.getHex();
                        }
                        sq.material.color.set(0x6c5ce7);
                        sq.material.emissive = new THREE.Color(0x6c5ce7);
                        sq.material.emissiveIntensity = 0.3;
                    }
                }
            }

            clearHighlights() {
                for (const sq of this.squares) {
                    if (sq.material._origColor) {
                        sq.material.color.set(sq.material._origColor);
                        sq.material._origColor = null;
                        sq.material.emissive = new THREE.Color(0x000000);
                        sq.material.emissiveIntensity = 0;
                    }
                }
            }

            setBoardColors(colors) {
                this.boardColors = colors;
                for (let i = 0; i < this.squares.length; i++) {
                    const sq = this.squares[i];
                    const isDark = sq.userData.isDark;
                    const color = isDark ? colors[1] : colors[0];
                    sq.material.color.set(color);
                    sq.material._origColor = new THREE.Color(color).getHex();
                }
            }

            setPieceColor(color) {
                this.pieceColor = color;
                // Update existing pieces
                for (const p of this.pieces) {
                    if (p.material) {
                        p.material.color.set(color);
                    }
                    if (p.children) {
                        p.children.forEach(ch => {
                            if (ch.material) ch.material.color.set(color);
                        });
                    }
                }
            }

            animate() {
                if (!this.isReady) return;
                requestAnimationFrame(() => this.animate());

                this.clock += 0.005;

                // Animate background particles
                if (this.backgroundParticles) {
                    this.backgroundParticles.rotation.y += 0.0003;
                }

                this.controls.update();
                this.renderer.render(this.scene, this.camera);
            }

            setupResize() {
                const resize = () => {
                    const w = this.container.clientWidth || window.innerWidth;
                    const h = this.container.clientHeight || window.innerHeight;
                    this.camera.aspect = w / h;
                    this.camera.updateProjectionMatrix();
                    this.renderer.setSize(w, h);
                };
                window.addEventListener('resize', resize);
                window.addEventListener('orientationchange', () => setTimeout(resize, 300));
                this.resize = resize;
            }

            resetCamera() {
                this.camera.position.set(7, 6, 9);
                this.controls.target.set(0, 0, 0);
                this.controls.update();
            }

            setGraphicsQuality(quality) {
                this.graphicsQuality = quality;
                const pixelRatio = quality === 'low' ? 1 :
                    quality === 'medium' ? 1.5 :
                    quality === 'high' ? 2 : 2.5;
                this.renderer.setPixelRatio(Math.min(pixelRatio, window.devicePixelRatio));
                // Adjust shadow quality
                if (quality === 'low') {
                    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
                    this.renderer.shadowMap.enabled = false;
                } else if (quality === 'medium') {
                    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
                    this.renderer.shadowMap.enabled = true;
                } else {
                    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
                    this.renderer.shadowMap.enabled = true;
                }
            }

            dispose() {
                if (this.renderer) {
                    this.renderer.dispose();
                    if (this.renderer.domElement && this.renderer.domElement.parentNode) {
                        this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
                    }
                }
            }
        }

        // =============================================================
        // 7. MAIN APPLICATION
        // =============================================================
        class RoyalBoardApp {
            constructor() {
                this.renderer = null;
                this.chessEngine = new ChessEngine();
                this.checkersEngine = new CheckersEngine();
                this.gameMode = 'chess'; // 'chess' | 'checkers'
                this.currentEngine = this.chessEngine;
                this.isLocalGame = true;
                this.isAIGame = false;
                this.aiDifficulty = 'normal';
                this.aiThinking = false;
                this.selectedSquare = null;
                this.legalMoves = [];
                this.moveCount = 0;
                this.timerInterval = null;
                this.timerSeconds = 0;
                this.gameActive = false;
                this.stats = Storage.get('stats', { games: 0, wins: 0, losses: 0, draws: 0 });
                this.profile = Storage.get('profile', { name: 'Grandmaster', level: 1, xp: 0 });
                this.friends = Storage.get('friends', []);
                this.settings = Storage.get('settings', {
                    darkMode: true,
                    boardStyle: 'classic',
                    pieceStyle: 'classic',
                    musicVol: 60,
                    soundVol: 80,
                    animSpeed: 1,
                    graphics: 'high',
                });
                this.boardColors = ['#d4a574', '#8B6B4D'];
                this.pieceColor = '#f0f0f0';
                this.pieceColorDark = '#1a1a2e';
                this.sound = new SoundSystem().init();
                this.toasts = [];
                this.moveHistoryEntries = [];
                this.isPromotionPending = false;
                this.promotionCallback = null;
                this.confettiActive = false;

                this.init();
            }

            init() {
                // Setup renderer
                const container = document.getElementById('game-canvas');
                this.renderer = new GameRenderer(container);

                // Apply settings
                this.applySettings();

                // Setup UI
                this.setupUI();

                // Load game
                this.startGame();

                // Hide loading screen
                setTimeout(() => {
                    document.getElementById('loading-screen').classList.add('hidden');
                }, 600);

                // Auto-save stats periodically
                setInterval(() => this.saveStats(), 5000);

                // Keyboard shortcuts
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'u' || e.key === 'U') this.undoMove();
                    if (e.key === 'r' || e.key === 'R') this.redoMove();
                    if (e.key === 'h' || e.key === 'H') this.showHint();
                    if (e.key === ' ' || e.key === 'Space') { e.preventDefault();
                        this.resetGame(); }
                    if (e.key === 'c' || e.key === 'C') this.renderer.resetCamera();
                });

                // Friend list from storage
                this.renderFriends();

                // Update profile UI
                this.updateProfileUI();

                // Update stats UI
                this.updateStatsUI();

                console.log('♚ Royal Board initialized.');
            }

            applySettings() {
                const s = this.settings;
                // Dark mode
                if (!s.darkMode) {
                    document.body.classList.add('light-mode');
                    document.getElementById('toggle-darkmode').classList.remove('active');
                    this.renderer.scene.background = new THREE.Color(0xf0f0f5);
                } else {
                    document.body.classList.remove('light-mode');
                    document.getElementById('toggle-darkmode').classList.add('active');
                    this.renderer.scene.background = new THREE.Color(0x0a0a12);
                }
                // Graphics
                this.renderer.setGraphicsQuality(s.graphics || 'high');
                // Board style
                this.applyBoardStyle(s.boardStyle || 'classic');
                // Piece style
                this.applyPieceStyle(s.pieceStyle || 'classic');
                // Animation speed
                // Audio
                document.getElementById('music-volume').value = s.musicVol || 60;
                document.getElementById('music-volume-label').textContent = (s.musicVol || 60) + '%';
                document.getElementById('sound-volume').value = s.soundVol || 80;
                document.getElementById('sound-volume-label').textContent = (s.soundVol || 80) + '%';
                this.sound.volume = (s.soundVol || 80) / 100;
                // Board colors from storage
                const storedColors = Storage.get('boardColors', null);
                if (storedColors) {
                    this.boardColors = storedColors;
                    this.renderer.setBoardColors(storedColors);
                }
                const storedPieceColor = Storage.get('pieceColor', null);
                if (storedPieceColor) {
                    this.pieceColor = storedPieceColor;
                    this.renderer.setPieceColor(storedPieceColor);
                }
            }

            applyBoardStyle(style) {
                this.renderer.boardStyle = style;
                const colors = {
                    classic: ['#d4a574', '#8B6B4D'],
                    marble: ['#e8e0d8', '#b8a8a0'],
                    glass: ['#c8e0f0', '#80b0d0'],
                    neon: ['#1a1a2e', '#6c5ce7'],
                    gold: ['#f1c40f', '#d4a017'],
                    carbon: ['#2d2d2d', '#1a1a1a'],
                    fantasy: ['#8b7cf0', '#6c5ce7'],
                    cyber: ['#0a0a1a', '#00d2d3'],
                    medieval: ['#8B6B4D', '#5a3d2b'],
                };
                const c = colors[style] || colors.classic;
                this.boardColors = c;
                this.renderer.setBoardColors(c);
                Storage.set('boardColors', c);
                document.getElementById('board-style').value = style;
            }

            applyPieceStyle(style) {
                this.renderer.pieceStyle = style;
                // Rebuild pieces with new style
                this.updateBoard();
                document.getElementById('piece-style').value = style;
            }

            startGame() {
                this.chessEngine.init();
                this.checkersEngine.init();
                this.currentEngine = this.gameMode === 'chess' ? this.chessEngine : this.checkersEngine;
                this.selectedSquare = null;
                this.legalMoves = [];
                this.moveCount = 0;
                this.moveHistoryEntries = [];
                this.gameActive = true;
                this.isPromotionPending = false;
                this.updateBoard();
                this.updateUI();
                this.renderer.clearHighlights();
                document.getElementById('move-history-list').innerHTML = '';
                document.getElementById('move-history').classList.remove('open');
                this.stopTimer();
                this.startTimer();
                this.sound.click();
            }

            resetGame() {
                this.sound.click();
                this.startGame();
                this.renderer.resetCamera();
                this.showToast('Game reset', 'info');
            }

            getCurrentBoard() {
                return this.currentEngine.board;
            }

            updateBoard() {
                const engine = this.currentEngine;
                this.renderer.updatePiecesFromState(engine, this.gameMode);
                // Update piece colors
                this.renderer.setPieceColor(this.pieceColor);
                // Update highlights
                if (this.selectedSquare) {
                    const moves = this.currentEngine.getLegalMoves(this.currentEngine.turn);
                    const highlights = moves
                        .filter(m => m.from[0] === this.selectedSquare[0] && m.from[1] === this.selectedSquare[1])
                        .map(m => m.to);
                    this.renderer.highlightSquares(highlights);
                    // Highlight selected square
                    this.renderer.highlightSquares([this.selectedSquare]);
                } else {
                    this.renderer.clearHighlights();
                }
            }

            updateUI() {
                const engine = this.currentEngine;
                const turn = engine.turn;
                const turnLabel = turn.charAt(0).toUpperCase() + turn.slice(1);
                document.getElementById('turn-label').textContent = turnLabel;
                const dot = document.getElementById('turn-dot');
                dot.className = 'color-dot ' + turn;
                document.getElementById('status-text').textContent = engine.gameOver ?
                    (engine.winner ? engine.winner + ' wins!' : 'Draw!') :
                    turnLabel + '\'s turn';
                if (engine.gameOver) {
                    document.getElementById('status-badge').style.borderColor = engine.winner ? 'rgba(46,213,115,0.3)' :
                        'rgba(255,213,61,0.3)';
                } else {
                    document.getElementById('status-badge').style.borderColor = 'rgba(46,213,115,0.2)';
                }

                // Update mode buttons
                document.querySelectorAll('.game-mode-btn').forEach(b => {
                    b.classList.toggle('active', b.dataset.mode === this.gameMode);
                });

                // Update move history
                this.updateMoveHistoryUI();
            }

            updateMoveHistoryUI() {
                const list = document.getElementById('move-history-list');
                list.innerHTML = '';
                const entries = this.moveHistoryEntries;
                for (let i = 0; i < entries.length; i += 2) {
                    const div = document.createElement('div');
                    div.className = 'mh-entry';
                    const num = Math.floor(i / 2) + 1;
                    const m1 = entries[i] || '...';
                    const m2 = entries[i + 1] || '';
                    div.innerHTML = `<span class="mh-num">${num}.</span> ${m1} ${m2}`;
                    list.appendChild(div);
                }
                if (entries.length === 0) {
                    const div = document.createElement('div');
                    div.className = 'mh-entry';
                    div.style.color = 'var(--text-muted)';
                    div.textContent = 'No moves yet';
                    list.appendChild(div);
                }
                list.scrollTop = list.scrollHeight;
            }

            onSquareClick(row, col) {
                if (this.aiThinking || this.isPromotionPending) return;
                if (this.currentEngine.gameOver) {
                    this.showToast('Game is over. Press reset to play again.', 'info');
                    return;
                }

                const engine = this.currentEngine;
                const piece = engine.board[row][col];
                const turn = engine.turn;

                // If clicking on a legal move target
                if (this.selectedSquare) {
                    const move = this.legalMoves.find(m =>
                        m.from[0] === this.selectedSquare[0] &&
                        m.from[1] === this.selectedSquare[1] &&
                        m.to[0] === row &&
                        m.to[1] === col
                    );
                    if (move) {
                        this.executeMove(move);
                        return;
                    }
                }

                // Select a piece
                if (piece && piece.color === turn) {
                    this.selectedSquare = [row, col];
                    this.legalMoves = engine.getLegalMoves(turn);
                    this.updateBoard();
                    this.updateUI();
                    this.sound.click();
                } else {
                    this.selectedSquare = null;
                    this.legalMoves = [];
                    this.updateBoard();
                    this.sound.error();
                }
            }

            executeMove(move) {
                const engine = this.currentEngine;
                const from = move.from;
                const to = move.to;
                const piece = engine.board[from[0]][from[1]];
                const captured = engine.board[to[0]][to[1]];

                // Promotion handling
                if (move.promotion) {
                    this.isPromotionPending = true;
                    this.promotionCallback = (pieceType) => {
                        this.isPromotionPending = false;
                        // Modify the move to include promotion
                        move.promotionType = pieceType;
                        this._doExecuteMove(move);
                    };
                    document.getElementById('promotion-dialog').classList.add('open');
                    return;
                }

                this._doExecuteMove(move);
            }

            _doExecuteMove(move) {
                const engine = this.currentEngine;
                const result = engine.makeMove(move);

                // Play sound
                if (result.move.captured || result.move.enPassant) {
                    this.sound.capture();
                } else {
                    this.sound.move();
                }

                // Update move history
                const san = engine.getMoveSAN ? engine.getMoveSAN(move) :
                    `${String.fromCharCode(97 + move.from[1])}${8 - move.from[0]}→${String.fromCharCode(97 + move.to[1])}${8 - move.to[0]}`;
                this.moveHistoryEntries.push(san);
                this.moveCount++;

                // Update board
                this.selectedSquare = null;
                this.legalMoves = [];
                this.updateBoard();
                this.updateUI();

                // Check game over
                if (result.gameState && result.gameState.over) {
                    this.gameActive = false;
                    this.stopTimer();
                    this.sound.victory();
                    const winner = result.gameState.winner;
                    if (winner) {
                        this.showToast(`🏆 ${winner.charAt(0).toUpperCase() + winner.slice(1)} wins!`, 'success');
                        if (winner === 'white') this.stats.wins++;
                        else this.stats.losses++;
                        this.spawnConfetti();
                    } else {
                        this.showToast('🤝 Draw!', 'info');
                        this.stats.draws++;
                    }
                    this.stats.games++;
                    this.saveStats();
                    this.updateStatsUI();
                    this.updateProfileUI();
                } else {
                    // AI turn
                    if (this.isAIGame && engine.turn === (this.gameMode === 'chess' ? 'black' : 'black')) {
                        this.scheduleAIMove();
                    }
                }

                // Update timer
                this.timerSeconds = 0;
            }

            scheduleAIMove() {
                if (this.aiThinking) return;
                this.aiThinking = true;
                document.getElementById('status-text').textContent = 'AI thinking...';

                setTimeout(() => {
                    this.doAIMove();
                }, 400 + Math.random() * 300);
            }

            doAIMove() {
                const engine = this.currentEngine;
                const color = engine.turn;
                const moves = engine.getLegalMoves(color);

                if (moves.length === 0) {
                    this.aiThinking = false;
                    return;
                }

                // Simple AI: score moves
                let scored = moves.map(m => {
                    let score = 0;
                    const captured = engine.board[m.to[0]][m.to[1]];
                    if (captured) {
                        const values = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100, man: 1 };
                        score += (values[captured.type] || 1) * 10;
                    }
                    // Prefer center
                    const centerDist = Math.abs(m.to[0] - 3.5) + Math.abs(m.to[1] - 3.5);
                    score += (7 - centerDist) * 2;
                    // Prefer promotions
                    if (m.promotion) score += 20;
                    // Randomness based on difficulty
                    const difficulty = this.aiDifficulty;
                    const randomFactor = difficulty === 'easy' ? 0.6 :
                        difficulty === 'normal' ? 0.3 :
                        difficulty === 'hard' ? 0.1 :
                        difficulty === 'expert' ? 0.05 :
                        difficulty === 'master' ? 0.02 : 0.3;
                    score += (Math.random() - 0.5) * randomFactor * 20;
                    return { move: m, score };
                });

                scored.sort((a, b) => b.score - a.score);
                const best = scored[0].move;

                this.aiThinking = false;
                this.executeMove(best);
            }

            undoMove() {
                if (this.aiThinking || this.isPromotionPending) return;
                const engine = this.currentEngine;
                if (engine.undoStack.length === 0) {
                    this.showToast('Nothing to undo', 'info');
                    return;
                }
                // In a full implementation we'd restore state
                // For now, just reset the game
                this.showToast('Undo not fully implemented in this demo', 'info');
                this.sound.click();
            }

            redoMove() {
                if (this.aiThinking || this.isPromotionPending) return;
                this.showToast('Redo not fully implemented in this demo', 'info');
                this.sound.click();
            }

            showHint() {
                if (this.aiThinking || this.isPromotionPending) return;
                const engine = this.currentEngine;
                const color = engine.turn;
                const moves = engine.getLegalMoves(color);
                if (moves.length === 0) {
                    this.showToast('No moves available', 'info');
                    return;
                }
                // Pick a random legal move as hint
                const hint = moves[Math.floor(Math.random() * moves.length)];
                this.renderer.highlightSquares([hint.from, hint.to]);
                this.sound.hint();
                this.showToast(`Hint: ${String.fromCharCode(97 + hint.from[1])}${8 - hint.from[0]} → ${String.fromCharCode(97 + hint.to[1])}${8 - hint.to[0]}`, 'info');
                setTimeout(() => this.updateBoard(), 1500);
            }

            // ====== TIMER ======
            startTimer() {
                this.stopTimer();
                this.timerSeconds = 0;
                this.timerInterval = setInterval(() => {
                    this.timerSeconds++;
                    const mins = String(Math.floor(this.timerSeconds / 60)).padStart(2, '0');
                    const secs = String(this.timerSeconds % 60).padStart(2, '0');
                    document.getElementById('gi-timer').textContent = `${mins}:${secs}`;
                }, 1000);
            }

            stopTimer() {
                if (this.timerInterval) {
                    clearInterval(this.timerInterval);
                    this.timerInterval = null;
                }
            }

            // ====== STATS ======
            saveStats() {
                Storage.set('stats', this.stats);
                Storage.set('profile', this.profile);
            }

            updateStatsUI() {
                document.getElementById('stat-games').textContent = this.stats.games || 0;
                document.getElementById('stat-wins').textContent = this.stats.wins || 0;
                document.getElementById('stat-losses').textContent = this.stats.losses || 0;
                document.getElementById('stat-draws').textContent = this.stats.draws || 0;
                const total = (this.stats.wins || 0) + (this.stats.losses || 0);
                const rate = total > 0 ? Math.round((this.stats.wins || 0) / total * 100) : 0;
                document.getElementById('stat-winrate').textContent = rate + '%';
            }

            updateProfileUI() {
                document.getElementById('profile-name').value = this.profile.name || 'Grandmaster';
                document.getElementById('profile-level').textContent = this.profile.level || 1;
                document.getElementById('profile-xp').textContent = this.profile.xp || 0;
                document.getElementById('profile-wins').textContent = this.stats.wins || 0;
            }

            // ====== FRIENDS ======
            renderFriends() {
                const list = document.getElementById('friend-list');
                list.innerHTML = '';
                if (this.friends.length === 0) {
                    list.innerHTML =
                        `<div style="padding:10px 14px;background:var(--bg-card);border-radius:var(--radius-xs);border:1px solid var(--border-color);color:var(--text-muted);font-size:13px;"><i class="fas fa-user-circle" style="margin-right:8px;"></i> No friends yet</div>`;
                    return;
                }
                for (const f of this.friends) {
                    const div = document.createElement('div');
                    div.style.cssText =
                        'padding:10px 14px;background:var(--bg-card);border-radius:var(--radius-xs);border:1px solid var(--border-color);display:flex;justify-content:space-between;align-items:center;';
                    const status = f.online ? '🟢 Online' : '⚫ Offline';
                    div.innerHTML =
                        `<span><i class="fas fa-user-circle" style="margin-right:8px;color:var(--primary);"></i> ${f.name} <span style="font-size:11px;color:var(--text-muted);">${status}</span></span>
                                     <button class="gi-btn" data-friend="${f.name}" style="font-size:10px;padding:2px 10px;"><i class="fas fa-gamepad"></i> Invite</button>`;
                    list.appendChild(div);
                }
            }

            // ====== TOASTS ======
            showToast(msg, type = 'info') {
                const container = document.getElementById('toast-container');
                const toast = document.createElement('div');
                toast.className = `toast ${type}`;
                const icons = { success: '✅', error: '❌', info: 'ℹ️' };
                toast.innerHTML = `<span>${icons[type] || 'ℹ️'}</span> ${msg}`;
                container.appendChild(toast);
                setTimeout(() => {
                    toast.style.opacity = '0';
                    toast.style.transform = 'translateY(-20px)';
                    setTimeout(() => toast.remove(), 300);
                }, 3000);
            }

            // ====== CONFETTI ======
            spawnConfetti() {
                if (this.confettiActive) return;
                this.confettiActive = true;
                const container = document.getElementById('confetti-container');
                const colors = ['#6c5ce7', '#ff6b6b', '#feca57', '#2ed573', '#00d2d3', '#ff9ff3', '#f368e0', '#ffd93d'];
                for (let i = 0; i < 80; i++) {
                    const el = document.createElement('div');
                    el.className = 'confetti-piece';
                    el.style.left = Utils.random(0, 100) + '%';
                    el.style.background = colors[Utils.randomInt(0, colors.length - 1)];
                    el.style.width = Utils.random(6, 14) + 'px';
                    el.style.height = Utils.random(6, 14) + 'px';
                    el.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
                    el.style.animationDuration = Utils.random(1.5, 3.5) + 's';
                    el.style.animationDelay = Utils.random(0, 1.2) + 's';
                    el.style.transform = `rotate(${Utils.random(0, 360)}deg)`;
                    container.appendChild(el);
                }
                setTimeout(() => {
                    container.innerHTML = '';
                    this.confettiActive = false;
                }, 4000);
            }

            // ====== UI SETUP ======
            setupUI() {
                // Mode buttons
                document.querySelectorAll('.game-mode-btn').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const mode = btn.dataset.mode;
                        if (mode === this.gameMode) return;
                        this.gameMode = mode;
                        this.currentEngine = mode === 'chess' ? this.chessEngine : this.checkersEngine;
                        this.sound.click();
                        this.startGame();
                        this.showToast(`Switched to ${mode.charAt(0).toUpperCase() + mode.slice(1)}`, 'info');
                    });
                });

                // Side nav
                document.querySelectorAll('.side-panel .nav-btn').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const panel = btn.dataset.panel;
                        document.querySelectorAll('.side-panel .nav-btn').forEach(b => b.classList.remove(
                        'active'));
                        btn.classList.add('active');
                        this.openMenu(panel);
                    });
                });

                // Close buttons
                document.querySelectorAll('[data-close]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const id = btn.dataset.close;
                        document.getElementById(id).classList.remove('open');
                    });
                });

                // Menu items
                document.querySelectorAll('.menu-item[data-action]').forEach(item => {
                    item.addEventListener('click', () => {
                        const action = item.dataset.action;
                        this.handleMenuAction(action);
                    });
                });

                // Top bar buttons
                document.getElementById('btn-undo').addEventListener('click', () => this.undoMove());
                document.getElementById('btn-redo').addEventListener('click', () => this.redoMove());
                document.getElementById('btn-reset').addEventListener('click', () => this.resetGame());
                document.getElementById('btn-menu').addEventListener('click', () => {
                    document.getElementById('menu-home').classList.toggle('open');
                    this.sound.click();
                });

                // Game info buttons
                document.getElementById('gi-hint').addEventListener('click', () => this.showHint());
                document.getElementById('gi-play-ai').addEventListener('click', () => {
                    this.isAIGame = !this.isAIGame;
                    if (this.isAIGame) {
                        document.getElementById('gi-play-ai').innerHTML = '<i class="fas fa-robot"></i> AI On';
                        document.getElementById('gi-play-ai').classList.add('primary');
                        this.showToast('AI mode enabled', 'info');
                        // If it's black's turn, AI moves
                        if (this.currentEngine.turn === 'black') {
                            setTimeout(() => this.scheduleAIMove(), 300);
                        }
                    } else {
                        document.getElementById('gi-play-ai').innerHTML = '<i class="fas fa-robot"></i> vs AI';
                        document.getElementById('gi-play-ai').classList.remove('primary');
                        this.showToast('AI mode disabled', 'info');
                    }
                    this.sound.click();
                });
                document.getElementById('gi-move-history').addEventListener('click', () => {
                    document.getElementById('move-history').classList.toggle('open');
                    this.sound.click();
                });

                // Board click via raycasting
                this.setupBoardInteraction();

                // Settings
                document.getElementById('toggle-darkmode').addEventListener('click', function() {
                    this.classList.toggle('active');
                    const isDark = this.classList.contains('active');
                    document.body.classList.toggle('light-mode', !isDark);
                    document.querySelector('#ui-overlay .menu-overlay').style.setProperty('--bg-primary', isDark ?
                        '#0a0a12' : '#f0f0f5');
                    Storage.set('settings', { ...Storage.get('settings', {}), darkMode: isDark });
                    if (isDark) {
                        app.renderer.scene.background = new THREE.Color(0x0a0a12);
                    } else {
                        app.renderer.scene.background = new THREE.Color(0xf0f0f5);
                    }
                    app.sound.click();
                });

                document.getElementById('board-style').addEventListener('change', function() {
                    app.applyBoardStyle(this.value);
                    Storage.set('settings', { ...Storage.get('settings', {}), boardStyle: this.value });
                    app.sound.click();
                });

                document.getElementById('piece-style').addEventListener('change', function() {
                    app.applyPieceStyle(this.value);
                    Storage.set('settings', { ...Storage.get('settings', {}), pieceStyle: this.value });
                    app.sound.click();
                });

                // Audio sliders
                document.getElementById('music-volume').addEventListener('input', function() {
                    document.getElementById('music-volume-label').textContent = this.value + '%';
                    Storage.set('settings', { ...Storage.get('settings', {}), musicVol: parseInt(this.value) });
                });
                document.getElementById('sound-volume').addEventListener('input', function() {
                    document.getElementById('sound-volume-label').textContent = this.value + '%';
                    app.sound.volume = parseInt(this.value) / 100;
                    Storage.set('settings', { ...Storage.get('settings', {}), soundVol: parseInt(this.value) });
                });

                document.getElementById('anim-speed').addEventListener('change', function() {
                    Storage.set('settings', { ...Storage.get('settings', {}), animSpeed: parseFloat(this.value) });
                    app.sound.click();
                });

                document.getElementById('graphics-quality').addEventListener('change', function() {
                    app.renderer.setGraphicsQuality(this.value);
                    Storage.set('settings', { ...Storage.get('settings', {}), graphics: this.value });
                    app.sound.click();
                });

                document.getElementById('btn-reset-camera').addEventListener('click', () => {
                    app.renderer.resetCamera();
                    app.sound.click();
                });

                // Board color picker
                document.querySelectorAll('#board-color-grid .color-swatch').forEach(el => {
                    el.addEventListener('click', function() {
                        document.querySelectorAll('#board-color-grid .color-swatch').forEach(s => s.classList
                            .remove('active'));
                        this.classList.add('active');
                        const color = this.dataset.color;
                        const colors = [color, app.boardColors[1]];
                        app.boardColors = colors;
                        app.renderer.setBoardColors(colors);
                        Storage.set('boardColors', colors);
                        app.sound.click();
                    });
                });

                // Piece color picker
                document.querySelectorAll('#piece-color-grid .color-swatch').forEach(el => {
                    el.addEventListener('click', function() {
                        document.querySelectorAll('#piece-color-grid .color-swatch').forEach(s => s.classList
                            .remove('active'));
                        this.classList.add('active');
                        const color = this.dataset.color;
                        app.pieceColor = color;
                        app.renderer.setPieceColor(color);
                        Storage.set('pieceColor', color);
                        app.sound.click();
                    });
                });

                // Toggles
                document.getElementById('toggle-glow').addEventListener('click', function() {
                    this.classList.toggle('active');
                    app.renderer.glowEnabled = this.classList.contains('active');
                    app.updateBoard();
                    app.sound.click();
                });
                document.getElementById('toggle-reflection').addEventListener('click', function() {
                    this.classList.toggle('active');
                    app.renderer.reflectionEnabled = this.classList.contains('active');
                    app.updateBoard();
                    app.sound.click();
                });
                document.getElementById('toggle-outline').addEventListener('click', function() {
                    this.classList.toggle('active');
                    app.renderer.outlineEnabled = this.classList.contains('active');
                    app.updateBoard();
                    app.sound.click();
                });
                document.getElementById('piece-opacity').addEventListener('input', function() {
                    app.renderer.opacity = parseInt(this.value) / 100;
                    app.updateBoard();
                });

                // Promotion dialog
                document.querySelectorAll('#promotion-options .gi-btn').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const piece = btn.dataset.piece;
                        if (app.promotionCallback) {
                            app.promotionCallback(piece);
                        }
                        document.getElementById('promotion-dialog').classList.remove('open');
                    });
                });
                document.getElementById('promotion-close').addEventListener('click', () => {
                    document.getElementById('promotion-dialog').classList.remove('open');
                    if (app.promotionCallback) {
                        app.promotionCallback('queen');
                    }
                });

                // Profile save
                document.getElementById('btn-save-profile').addEventListener('click', () => {
                    const name = document.getElementById('profile-name').value.trim() || 'Grandmaster';
                    app.profile.name = name;
                    app.saveStats();
                    app.showToast('Profile saved!', 'success');
                    app.sound.click();
                });

                // Friends
                document.getElementById('btn-add-friend').addEventListener('click', () => {
                    const input = document.getElementById('friend-input');
                    const name = input.value.trim();
                    if (name && !app.friends.find(f => f.name === name)) {
                        app.friends.push({ name, online: Math.random() > 0.5 });
                        Storage.set('friends', app.friends);
                        app.renderFriends();
                        input.value = '';
                        app.showToast(`Added ${name} to friends`, 'success');
                        app.sound.click();
                    } else if (name) {
                        app.showToast('Friend already exists', 'error');
                        app.sound.error();
                    }
                });
                document.getElementById('btn-invite').addEventListener('click', () => {
                    const code = 'ROOM-' + Utils.uid().slice(0, 6).toUpperCase();
                    app.showToast(`Invite code: ${code}`, 'info');
                    app.sound.click();
                    // Copy to clipboard
                    navigator.clipboard?.writeText(code).catch(() => {});
                });
                document.getElementById('btn-qr').addEventListener('click', () => {
                    app.showToast('📱 QR Code: Scan to join', 'info');
                    app.sound.click();
                });

                // Keyboard shortcuts for menus
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape') {
                        document.querySelectorAll('.menu-overlay.open').forEach(el => el.classList.remove('open'));
                        document.getElementById('move-history').classList.remove('open');
                        document.getElementById('promotion-dialog').classList.remove('open');
                    }
                });
            }

            setupBoardInteraction() {
                const raycaster = new THREE.Raycaster();
                const mouse = new THREE.Vector2();
                const renderer = this.renderer;

                const onClick = (event) => {
                    const rect = renderer.renderer.domElement.getBoundingClientRect();
                    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
                    const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
                    mouse.set(x, y);

                    raycaster.setFromCamera(mouse, renderer.camera);
                    const intersects = raycaster.intersectObjects(renderer.squares);

                    if (intersects.length > 0) {
                        const hit = intersects[0].object;
                        const row = hit.userData.row;
                        const col = hit.userData.col;
                        if (row !== undefined && col !== undefined) {
                            this.onSquareClick(row, col);
                        }
                    }
                };

                renderer.renderer.domElement.addEventListener('click', onClick);
                renderer.renderer.domElement.addEventListener('touchstart', (e) => {
                    const touch = e.touches[0];
                    if (touch) {
                        const rect = renderer.renderer.domElement.getBoundingClientRect();
                        const x = ((touch.clientX - rect.left) / rect.width) * 2 - 1;
                        const y = -((touch.clientY - rect.top) / rect.height) * 2 + 1;
                        mouse.set(x, y);
                        raycaster.setFromCamera(mouse, renderer.camera);
                        const intersects = raycaster.intersectObjects(renderer.squares);
                        if (intersects.length > 0) {
                            const hit = intersects[0].object;
                            const row = hit.userData.row;
                            const col = hit.userData.col;
                            if (row !== undefined && col !== undefined) {
                                this.onSquareClick(row, col);
                            }
                        }
                    }
                }, { passive: true });
            }

            openMenu(panel) {
                const map = {
                    home: 'menu-home',
                    settings: 'menu-settings',
                    stats: 'menu-stats',
                    friends: 'menu-friends',
                    profile: 'menu-profile',
                };
                const id = map[panel];
                if (id) {
                    document.querySelectorAll('.menu-overlay').forEach(el => el.classList.remove('open'));
                    document.getElementById(id).classList.add('open');
                    // Update stats if opening stats
                    if (panel === 'stats') this.updateStatsUI();
                    if (panel === 'profile') this.updateProfileUI();
                    if (panel === 'friends') this.renderFriends();
                    this.sound.click();
                }
            }

            handleMenuAction(action) {
                const map = {
                    'play-online': () => { this.showToast('🌐 Online mode coming soon!', 'info');
                        this.sound.click(); },
                    'play-local': () => { this.isAIGame = false;
                        document.getElementById('gi-play-ai').innerHTML = '<i class="fas fa-robot"></i> vs AI';
                        document.getElementById('gi-play-ai').classList.remove('primary');
                        this.startGame();
                        document.querySelectorAll('.menu-overlay').forEach(el => el.classList.remove('open'));
                        this.showToast('👥 Local game started', 'success');
                        this.sound.click(); },
                    'play-ai': () => { this.isAIGame = true;
                        document.getElementById('gi-play-ai').innerHTML = '<i class="fas fa-robot"></i> AI On';
                        document.getElementById('gi-play-ai').classList.add('primary');
                        this.startGame();
                        document.querySelectorAll('.menu-overlay').forEach(el => el.classList.remove('open'));
                        this.showToast('🤖 AI game started', 'success');
                        this.sound.click(); },
                    'customize': () => { document.querySelectorAll('.menu-overlay').forEach(el => el.classList.remove(
                        'open'));
                        document.getElementById('menu-customize').classList.add('open');
                        this.sound.click(); },
                    'friends': () => { document.querySelectorAll('.menu-overlay').forEach(el => el.classList.remove(
                        'open'));
                        document.getElementById('menu-friends').classList.add('open');
                        this.renderFriends();
                        this.sound.click(); },
                    'leaderboard': () => { document.querySelectorAll('.menu-overlay').forEach(el => el.classList.remove(
                        'open'));
                        document.getElementById('menu-leaderboard').classList.add('open');
                        this.sound.click(); },
                };
                if (map[action]) map[action]();
            }
        }

        // =============================================================
        // 8. INITIALIZE
        // =============================================================
        let app = null;

        document.addEventListener('DOMContentLoaded', () => {
            app = new RoyalBoardApp();

            // Expose for debugging
            window.__app = app;

            // Handle PWA install prompt
            let deferredPrompt;
            window.addEventListener('beforeinstallprompt', (e) => {
                e.preventDefault();
                deferredPrompt = e;
                // Could show install button here
            });
        });

        // Handle visibility change - pause/resume
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                if (app && app.timerInterval) {
                    // Pause timer? We'll keep it running for simplicity
                }
            }
        });

        console.log('♚ Royal Board - Premium 3D Chess & Checkers');
        console.log('📖 Press H for hint, U for undo, R for redo, Space to reset, C for camera reset');
   