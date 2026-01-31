// ゲームキャンバス設定
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const nextCanvasMobile = document.getElementById('next-canvas-mobile');
const nextCtxMobile = nextCanvasMobile ? nextCanvasMobile.getContext('2d') : null;

const COLS = 10;
const ROWS = 20;
const BLOCK_SIZE = 30;

// テトリミノの形
const SHAPES = [
  [[1, 1, 1, 1]],
  [[1, 1], [1, 1]],
  [[0, 1, 0], [1, 1, 1]],
  [[0, 1, 1], [1, 1, 0]],
  [[1, 1, 0], [0, 1, 1]],
  [[1, 0, 0], [1, 1, 1]],
  [[0, 0, 1], [1, 1, 1]]
];

// 色
const COLORS = [
  '#00f5ff',
  '#ffff00',
  '#aa00ff',
  '#00ff00',
  '#ff0000',
  '#0000ff',
  '#ff8800'
];

// ゲーム状態
let board = [];
let currentPiece = null;
let nextPiece = null;
let score = 0;
let lines = 0;
let level = 1;
let gameOver = false;
let dropInterval = 1000;
let lastDrop = 0;
let softDropActive = false; // 下キーによる落下中かどうか
let downKeyHeld = false; // 下キーが押されているかどうか
let pieceSpawnedWhileDownHeld = false; // 下キー押しっぱなし中に新ピースが出たか

// エフェクト用
let particles = [];
let screenShake = 0;
let flashLines = [];
let comboCount = 0;
let lastClearTime = 0;
let pulsePhase = 0;
let comboTexts = [];

// パーティクルクラス
class Particle {
  constructor(x, y, color) {
    this.x = x;
    this.y = y;
    this.color = color;
    this.vx = (Math.random() - 0.5) * 15;
    this.vy = (Math.random() - 0.5) * 15 - 5;
    this.life = 1;
    this.decay = 0.02 + Math.random() * 0.02;
    this.size = 4 + Math.random() * 6;
    this.rotation = Math.random() * Math.PI * 2;
    this.rotationSpeed = (Math.random() - 0.5) * 0.3;
  }

  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.vy += 0.5; // 重力
    this.life -= this.decay;
    this.rotation += this.rotationSpeed;
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);
    ctx.globalAlpha = this.life;
    ctx.fillStyle = this.color;
    ctx.shadowBlur = 10;
    ctx.shadowColor = this.color;
    ctx.fillRect(-this.size / 2, -this.size / 2, this.size, this.size);
    ctx.restore();
  }
}

// コンボテキストクラス
class ComboText {
  constructor(combo) {
    this.x = canvas.width / 2;
    this.y = canvas.height / 2;
    this.combo = combo;
    this.life = 1;
    this.scale = 0;
  }

  update() {
    this.life -= 0.02;
    this.y -= 2;
    this.scale = Math.min(1, this.scale + 0.1);
  }

  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = this.life;
    ctx.translate(this.x, this.y);
    ctx.scale(this.scale, this.scale);

    const text = this.combo >= 4 ? 'AMAZING!!' :
                 this.combo >= 3 ? 'GREAT!' :
                 this.combo >= 2 ? 'COMBO!' : '';

    if (text) {
      ctx.font = 'bold 48px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 4;
      ctx.strokeText(text, 0, 0);

      const gradient = ctx.createLinearGradient(0, -30, 0, 30);
      gradient.addColorStop(0, '#ff0');
      gradient.addColorStop(0.5, '#f80');
      gradient.addColorStop(1, '#f00');
      ctx.fillStyle = gradient;
      ctx.fillText(text, 0, 0);
    }

    ctx.font = 'bold 36px sans-serif';
    const comboNumText = `${this.combo} COMBO`;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    ctx.strokeText(comboNumText, 0, 50);
    ctx.fillStyle = '#fff';
    ctx.fillText(comboNumText, 0, 50);

    ctx.restore();
  }
}

// ボード初期化
function initBoard() {
  board = [];
  for (let row = 0; row < ROWS; row++) {
    board.push(new Array(COLS).fill(0));
  }
}

// ピース生成
function createPiece() {
  const index = Math.floor(Math.random() * SHAPES.length);
  return {
    shape: SHAPES[index],
    color: COLORS[index],
    x: Math.floor(COLS / 2) - Math.floor(SHAPES[index][0].length / 2),
    y: 0
  };
}

// ピースの回転
function rotatePiece(piece) {
  const rows = piece.shape.length;
  const cols = piece.shape[0].length;
  const rotated = [];
  for (let col = 0; col < cols; col++) {
    rotated.push([]);
    for (let row = rows - 1; row >= 0; row--) {
      rotated[col].push(piece.shape[row][col]);
    }
  }
  return rotated;
}

// 衝突判定
function collision(piece, offsetX = 0, offsetY = 0, newShape = null) {
  const shape = newShape || piece.shape;
  for (let row = 0; row < shape.length; row++) {
    for (let col = 0; col < shape[row].length; col++) {
      if (shape[row][col]) {
        const newX = piece.x + col + offsetX;
        const newY = piece.y + row + offsetY;
        if (newX < 0 || newX >= COLS || newY >= ROWS) {
          return true;
        }
        if (newY >= 0 && board[newY][newX]) {
          return true;
        }
      }
    }
  }
  return false;
}

// ピースをボードに固定
function lockPiece() {
  for (let row = 0; row < currentPiece.shape.length; row++) {
    for (let col = 0; col < currentPiece.shape[row].length; col++) {
      if (currentPiece.shape[row][col]) {
        const y = currentPiece.y + row;
        const x = currentPiece.x + col;
        if (y >= 0) {
          board[y][x] = currentPiece.color;
        }
      }
    }
  }
}

// パーティクル生成
function createParticles(row) {
  for (let col = 0; col < COLS; col++) {
    const color = board[row][col] || '#fff';
    const x = col * BLOCK_SIZE + BLOCK_SIZE / 2;
    const y = row * BLOCK_SIZE + BLOCK_SIZE / 2;
    for (let i = 0; i < 8; i++) {
      particles.push(new Particle(x, y, color));
    }
  }
}

// ライン消去
function clearLines() {
  let clearedRows = [];
  for (let row = ROWS - 1; row >= 0; row--) {
    if (board[row].every(cell => cell !== 0)) {
      clearedRows.push(row);
    }
  }

  if (clearedRows.length > 0) {
    // コンボ判定
    const now = Date.now();
    if (now - lastClearTime < 2000) {
      comboCount++;
    } else {
      comboCount = 1;
    }
    lastClearTime = now;

    // コンボテキスト表示
    if (comboCount >= 2) {
      comboTexts.push(new ComboText(comboCount));
    }

    // パーティクルと画面揺れ
    clearedRows.forEach(row => {
      createParticles(row);
      flashLines.push({ row, alpha: 1 });
    });

    screenShake = 5 + clearedRows.length * 5 + comboCount * 3;

    // 少し遅延してから消す（フラッシュ演出のため）
    setTimeout(() => {
      clearedRows.sort((a, b) => b - a).forEach(row => {
        board.splice(row, 1);
        board.unshift(new Array(COLS).fill(0));
      });
    }, 100);

    const points = [0, 100, 300, 500, 800];
    const comboBonus = comboCount > 1 ? comboCount * 50 : 0;
    score += (points[clearedRows.length] + comboBonus) * level;
    lines += clearedRows.length;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 100);
    updateInfo();
  }
}

// 情報更新
function updateInfo() {
  document.getElementById('score').textContent = score;
  document.getElementById('lines').textContent = lines;
  document.getElementById('level').textContent = level;
}

// 背景描画（脈動エフェクト）
function drawBackground() {
  pulsePhase += 0.02 + level * 0.005;
  const pulse = Math.sin(pulsePhase) * 0.5 + 0.5;
  const intensity = 20 + pulse * 15 * (level / 10);

  const gradient = ctx.createRadialGradient(
    canvas.width / 2, canvas.height / 2, 0,
    canvas.width / 2, canvas.height / 2, canvas.height
  );
  gradient.addColorStop(0, `rgb(${22 + intensity}, ${33 + intensity}, ${62 + intensity})`);
  gradient.addColorStop(1, '#0a0a15');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

// ボード描画
function drawBoard() {
  // 画面揺れの適用
  ctx.save();
  if (screenShake > 0) {
    const shakeX = (Math.random() - 0.5) * screenShake;
    const shakeY = (Math.random() - 0.5) * screenShake;
    ctx.translate(shakeX, shakeY);
    screenShake *= 0.9;
    if (screenShake < 0.5) screenShake = 0;
  }

  drawBackground();

  // グリッド線
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      ctx.strokeRect(col * BLOCK_SIZE, row * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
    }
  }

  // フラッシュライン描画
  flashLines = flashLines.filter(fl => {
    ctx.fillStyle = `rgba(255, 255, 255, ${fl.alpha})`;
    ctx.fillRect(0, fl.row * BLOCK_SIZE, canvas.width, BLOCK_SIZE);
    fl.alpha -= 0.05;
    return fl.alpha > 0;
  });

  // 固定されたブロック
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      if (board[row][col]) {
        drawBlock(ctx, col, row, board[row][col]);
      }
    }
  }

  ctx.restore();
}

// ブロック描画（光るエフェクト付き）
function drawBlock(context, x, y, color, offsetX = 0, offsetY = 0) {
  const px = x * BLOCK_SIZE + offsetX;
  const py = y * BLOCK_SIZE + offsetY;

  // 影
  context.fillStyle = 'rgba(0, 0, 0, 0.3)';
  context.fillRect(px + 3, py + 3, BLOCK_SIZE - 2, BLOCK_SIZE - 2);

  // メインブロック
  context.fillStyle = color;
  context.shadowBlur = 15;
  context.shadowColor = color;
  context.fillRect(px + 1, py + 1, BLOCK_SIZE - 2, BLOCK_SIZE - 2);
  context.shadowBlur = 0;

  // ハイライト
  context.fillStyle = 'rgba(255, 255, 255, 0.4)';
  context.fillRect(px + 1, py + 1, BLOCK_SIZE - 2, 4);
  context.fillRect(px + 1, py + 1, 4, BLOCK_SIZE - 2);

  // 内側の暗い部分
  context.fillStyle = 'rgba(0, 0, 0, 0.2)';
  context.fillRect(px + BLOCK_SIZE - 5, py + 5, 4, BLOCK_SIZE - 6);
  context.fillRect(px + 5, py + BLOCK_SIZE - 5, BLOCK_SIZE - 6, 4);
}

// ゴースト（設置プレビュー）描画
function drawGhost() {
  if (!currentPiece) return;

  let ghostY = currentPiece.y;
  while (!collision(currentPiece, 0, ghostY - currentPiece.y + 1)) {
    ghostY++;
  }

  ctx.globalAlpha = 0.3;
  for (let row = 0; row < currentPiece.shape.length; row++) {
    for (let col = 0; col < currentPiece.shape[row].length; col++) {
      if (currentPiece.shape[row][col]) {
        drawBlock(ctx, currentPiece.x + col, ghostY + row, currentPiece.color);
      }
    }
  }
  ctx.globalAlpha = 1;
}

// 現在のピース描画
function drawPiece() {
  if (!currentPiece) return;

  ctx.save();
  if (screenShake > 0) {
    const shakeX = (Math.random() - 0.5) * screenShake;
    const shakeY = (Math.random() - 0.5) * screenShake;
    ctx.translate(shakeX, shakeY);
  }

  for (let row = 0; row < currentPiece.shape.length; row++) {
    for (let col = 0; col < currentPiece.shape[row].length; col++) {
      if (currentPiece.shape[row][col]) {
        drawBlock(ctx, currentPiece.x + col, currentPiece.y + row, currentPiece.color);
      }
    }
  }
  ctx.restore();
}

// パーティクル更新・描画
function updateAndDrawParticles() {
  ctx.save();
  if (screenShake > 0) {
    const shakeX = (Math.random() - 0.5) * screenShake;
    const shakeY = (Math.random() - 0.5) * screenShake;
    ctx.translate(shakeX, shakeY);
  }

  particles = particles.filter(p => {
    p.update();
    p.draw(ctx);
    return p.life > 0;
  });
  ctx.restore();
}

// コンボテキスト更新・描画
function updateAndDrawComboTexts() {
  comboTexts = comboTexts.filter(ct => {
    ct.update();
    ct.draw(ctx);
    return ct.life > 0;
  });
}

// 次のピース描画
function drawNextPiece() {
  // PC用
  nextCtx.fillStyle = '#16213e';
  nextCtx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);

  if (!nextPiece) return;

  const offsetX = (nextCanvas.width - nextPiece.shape[0].length * BLOCK_SIZE) / 2;
  const offsetY = (nextCanvas.height - nextPiece.shape.length * BLOCK_SIZE) / 2;

  for (let row = 0; row < nextPiece.shape.length; row++) {
    for (let col = 0; col < nextPiece.shape[row].length; col++) {
      if (nextPiece.shape[row][col]) {
        drawBlock(nextCtx, col, row, nextPiece.color, offsetX, offsetY);
      }
    }
  }

  // モバイル用（小さいキャンバス）
  if (nextCtxMobile) {
    const mobileBlockSize = 15;
    nextCtxMobile.fillStyle = '#16213e';
    nextCtxMobile.fillRect(0, 0, nextCanvasMobile.width, nextCanvasMobile.height);

    const mobileOffsetX = (nextCanvasMobile.width - nextPiece.shape[0].length * mobileBlockSize) / 2;
    const mobileOffsetY = (nextCanvasMobile.height - nextPiece.shape.length * mobileBlockSize) / 2;

    for (let row = 0; row < nextPiece.shape.length; row++) {
      for (let col = 0; col < nextPiece.shape[row].length; col++) {
        if (nextPiece.shape[row][col]) {
          const px = col * mobileBlockSize + mobileOffsetX;
          const py = row * mobileBlockSize + mobileOffsetY;
          nextCtxMobile.fillStyle = nextPiece.color;
          nextCtxMobile.shadowBlur = 5;
          nextCtxMobile.shadowColor = nextPiece.color;
          nextCtxMobile.fillRect(px + 1, py + 1, mobileBlockSize - 2, mobileBlockSize - 2);
          nextCtxMobile.shadowBlur = 0;
        }
      }
    }
  }
}

// ゲームオーバー描画
function drawGameOver() {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // グリッチエフェクト
  const time = Date.now() * 0.01;
  const glitchOffset = Math.sin(time) * 3;

  ctx.save();
  ctx.translate(glitchOffset, 0);
  ctx.fillStyle = '#f00';
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GAME OVER', canvas.width / 2 + 2, canvas.height / 2 - 18);
  ctx.restore();

  ctx.save();
  ctx.translate(-glitchOffset, 0);
  ctx.fillStyle = '#0ff';
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GAME OVER', canvas.width / 2 - 2, canvas.height / 2 - 22);
  ctx.restore();

  ctx.fillStyle = '#fff';
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GAME OVER', canvas.width / 2, canvas.height / 2 - 20);

  ctx.fillStyle = '#8be9fd';
  ctx.font = '20px sans-serif';
  ctx.fillText('Rキーでリスタート', canvas.width / 2, canvas.height / 2 + 20);

  ctx.fillStyle = '#f8f8f2';
  ctx.font = '24px sans-serif';
  ctx.fillText(`SCORE: ${score}`, canvas.width / 2, canvas.height / 2 + 60);
}

// ピース落下
function drop() {
  if (!collision(currentPiece, 0, 1)) {
    currentPiece.y++;
  } else {
    lockPiece();
    clearLines();
    currentPiece = nextPiece;
    nextPiece = createPiece();
    softDropActive = false; // 新しいピースが出たらソフトドロップ解除
    if (downKeyHeld) {
      pieceSpawnedWhileDownHeld = true; // 下キー押しっぱなし中に新ピースが出た
    }
    drawNextPiece();
    if (collision(currentPiece)) {
      gameOver = true;
    }
  }
}

// 一気に落下
function hardDrop() {
  while (!collision(currentPiece, 0, 1)) {
    currentPiece.y++;
    score += 2;
  }
  // 着地エフェクト
  for (let col = 0; col < currentPiece.shape[0].length; col++) {
    for (let row = currentPiece.shape.length - 1; row >= 0; row--) {
      if (currentPiece.shape[row][col]) {
        const x = (currentPiece.x + col) * BLOCK_SIZE + BLOCK_SIZE / 2;
        const y = (currentPiece.y + row) * BLOCK_SIZE + BLOCK_SIZE;
        for (let i = 0; i < 3; i++) {
          const p = new Particle(x, y, currentPiece.color);
          p.vy = Math.abs(p.vy) * -0.5;
          p.vx *= 0.5;
          p.size *= 0.5;
          particles.push(p);
        }
        break;
      }
    }
  }
  screenShake = 5;
  updateInfo();
  drop();
}

// キー入力
document.addEventListener('keydown', (e) => {
  if (gameOver) {
    if (e.key === 'r' || e.key === 'R') {
      resetGame();
    }
    return;
  }

  switch (e.key) {
    case 'ArrowLeft':
      if (!collision(currentPiece, -1, 0)) {
        currentPiece.x--;
      }
      break;
    case 'ArrowRight':
      if (!collision(currentPiece, 1, 0)) {
        currentPiece.x++;
      }
      break;
    case 'ArrowDown':
      // 下キー押しっぱなしで新ピースが出た場合は無視
      if (pieceSpawnedWhileDownHeld) {
        break;
      }
      downKeyHeld = true;
      softDropActive = true;
      drop();
      score += 1;
      updateInfo();
      break;
    case 'ArrowUp':
      const rotated = rotatePiece(currentPiece);
      if (!collision(currentPiece, 0, 0, rotated)) {
        currentPiece.shape = rotated;
      }
      break;
    case ' ':
      hardDrop();
      break;
  }
});

// キーを離したらソフトドロップ解除
document.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowDown') {
    downKeyHeld = false;
    softDropActive = false;
    pieceSpawnedWhileDownHeld = false; // キーを離したらリセット
  }
});

// ゲームリセット
function resetGame() {
  initBoard();
  currentPiece = createPiece();
  nextPiece = createPiece();
  score = 0;
  lines = 0;
  level = 1;
  dropInterval = 1000;
  gameOver = false;
  particles = [];
  flashLines = [];
  comboCount = 0;
  comboTexts = [];
  softDropActive = false;
  downKeyHeld = false;
  pieceSpawnedWhileDownHeld = false;
  updateInfo();
  drawNextPiece();
}

// ゲームループ
function gameLoop(timestamp) {
  if (!gameOver) {
    // ソフトドロップ中でないときだけ自動落下
    const currentInterval = softDropActive ? dropInterval / 10 : dropInterval;
    if (timestamp - lastDrop > currentInterval) {
      drop();
      lastDrop = timestamp;
    }
  }

  drawBoard();
  drawGhost();
  drawPiece();
  updateAndDrawParticles();
  updateAndDrawComboTexts();

  if (gameOver) {
    drawGameOver();
  }

  requestAnimationFrame(gameLoop);
}

// ============================================
// モバイル操作
// ============================================

// 操作関数
function moveLeft() {
  if (gameOver) return;
  if (!collision(currentPiece, -1, 0)) {
    currentPiece.x--;
  }
}

function moveRight() {
  if (gameOver) return;
  if (!collision(currentPiece, 1, 0)) {
    currentPiece.x++;
  }
}

function moveDown() {
  if (gameOver) return;
  if (pieceSpawnedWhileDownHeld) return;
  drop();
  score += 1;
  updateInfo();
}

function rotate() {
  if (gameOver) return;
  const rotated = rotatePiece(currentPiece);
  if (!collision(currentPiece, 0, 0, rotated)) {
    currentPiece.shape = rotated;
  }
}

// ボタン操作
const btnLeft = document.getElementById('btn-left');
const btnRight = document.getElementById('btn-right');
const btnDown = document.getElementById('btn-down');
const btnRotate = document.getElementById('btn-rotate');
const btnHardDrop = document.getElementById('btn-hard-drop');

if (btnLeft) {
  btnLeft.addEventListener('touchstart', (e) => { e.preventDefault(); moveLeft(); });
  btnLeft.addEventListener('click', moveLeft);
}
if (btnRight) {
  btnRight.addEventListener('touchstart', (e) => { e.preventDefault(); moveRight(); });
  btnRight.addEventListener('click', moveRight);
}
if (btnDown) {
  let downInterval = null;
  btnDown.addEventListener('touchstart', (e) => {
    e.preventDefault();
    moveDown();
    downInterval = setInterval(moveDown, 100);
  });
  btnDown.addEventListener('touchend', () => {
    clearInterval(downInterval);
    pieceSpawnedWhileDownHeld = false;
  });
  btnDown.addEventListener('click', moveDown);
}
if (btnRotate) {
  btnRotate.addEventListener('touchstart', (e) => { e.preventDefault(); rotate(); });
  btnRotate.addEventListener('click', rotate);
}
if (btnHardDrop) {
  btnHardDrop.addEventListener('touchstart', (e) => { e.preventDefault(); hardDrop(); });
  btnHardDrop.addEventListener('click', hardDrop);
}

// スワイプ操作
let touchStartX = 0;
let touchStartY = 0;
let touchStartTime = 0;
let isSwiping = false;

canvas.addEventListener('touchstart', (e) => {
  const touch = e.touches[0];
  touchStartX = touch.clientX;
  touchStartY = touch.clientY;
  touchStartTime = Date.now();
  isSwiping = false;
}, { passive: true });

canvas.addEventListener('touchmove', (e) => {
  if (gameOver) return;

  const touch = e.touches[0];
  const deltaX = touch.clientX - touchStartX;
  const deltaY = touch.clientY - touchStartY;
  const threshold = 30;

  // 左右スワイプ
  if (Math.abs(deltaX) > threshold && Math.abs(deltaX) > Math.abs(deltaY)) {
    e.preventDefault();
    if (deltaX > 0) {
      moveRight();
    } else {
      moveLeft();
    }
    touchStartX = touch.clientX;
    isSwiping = true;
  }

  // 下スワイプ
  if (deltaY > threshold && Math.abs(deltaY) > Math.abs(deltaX)) {
    e.preventDefault();
    moveDown();
    touchStartY = touch.clientY;
    isSwiping = true;
  }
}, { passive: false });

canvas.addEventListener('touchend', (e) => {
  const touchDuration = Date.now() - touchStartTime;

  // 短いタップで回転
  if (!isSwiping && touchDuration < 200) {
    rotate();
  }

  pieceSpawnedWhileDownHeld = false;
}, { passive: true });

// ゲームオーバー時のリスタート（モバイル）
canvas.addEventListener('dblclick', () => {
  if (gameOver) {
    resetGame();
  }
});

// ゲーム開始
resetGame();
requestAnimationFrame(gameLoop);
