/* Classic 15x15 Ludo board geometry, shared by server (require) and browser (window.LudoBoard). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LudoBoard = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // The 52-cell main loop, clockwise, as [row, col] on a 15x15 grid.
  var PATH = [
    [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
    [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
    [0, 7], [0, 8],
    [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
    [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
    [7, 14], [8, 14],
    [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
    [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
    [14, 7], [14, 6],
    [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
    [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
    [7, 0], [6, 0]
  ];

  // Board index of each player's starting square (0..51).
  var STARTS = [0, 13, 26, 39];

  // Star safe squares: starts and the star 8 steps along from each start.
  var SAFE = [0, 8, 13, 21, 26, 34, 39, 47];

  // Straight home column, 5 cells, in the order they are entered.
  var HOME_COL = {
    0: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
    1: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
    2: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
    3: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]]
  };

  // Yard token slots (centre, in cell units) for each player's 6x6 corner.
  var YARD = {
    0: [[1.7, 1.7], [1.7, 3.9], [3.9, 1.7], [3.9, 3.9]],
    1: [[1.7, 10.6], [1.7, 12.9], [3.9, 10.6], [3.9, 12.9]],
    2: [[10.6, 10.6], [10.6, 12.9], [12.9, 10.6], [12.9, 12.9]],
    3: [[10.6, 1.7], [10.6, 3.9], [12.9, 1.7], [12.9, 3.9]]
  };

  // Yard rectangles for painting the corner blocks.
  var YARD_RECT = {
    0: { r: 0, c: 0 },
    1: { r: 0, c: 9 },
    2: { r: 9, c: 9 },
    3: { r: 9, c: 0 }
  };

  // Home column colour blocks (the tinted lane inside each arm).
  var HOME_TINT = {
    0: { r: 7, c: 1, w: 5, h: 1 },
    1: { r: 1, c: 7, w: 1, h: 5 },
    2: { r: 7, c: 9, w: 5, h: 1 },
    3: { r: 9, c: 7, w: 1, h: 5 }
  };

  var HOME_CENTER = [7.5, 7.5];
  var HOME_OFFSET = [
    [-0.42, -0.42], [-0.42, 0.42], [0.42, 0.42], [0.42, -0.42]
  ];

  var MAX_POS = 56; // 0..50 loop, 51..55 home column, 56 home

  function loopIndex(boardPlayer, pos) {
    return (STARTS[boardPlayer] + pos) % 52;
  }

  // Centre of a token in cell units [row, col] (0..15).
  function pointFor(boardPlayer, tokenIndex, pos) {
    var cell;
    if (pos < 0) {
      cell = YARD[boardPlayer][tokenIndex];
      return [cell[0], cell[1]];
    }
    if (pos <= 50) {
      cell = PATH[loopIndex(boardPlayer, pos)];
      return [cell[0] + 0.5, cell[1] + 0.5];
    }
    if (pos <= 55) {
      cell = HOME_COL[boardPlayer][pos - 51];
      return [cell[0] + 0.5, cell[1] + 0.5];
    }
    var off = HOME_OFFSET[tokenIndex];
    return [HOME_CENTER[0] + off[0], HOME_CENTER[1] + off[1]];
  }

  return {
    PATH: PATH,
    STARTS: STARTS,
    SAFE: SAFE,
    HOME_COL: HOME_COL,
    YARD: YARD,
    YARD_RECT: YARD_RECT,
    HOME_TINT: HOME_TINT,
    MAX_POS: MAX_POS,
    loopIndex: loopIndex,
    pointFor: pointFor
  };
});
