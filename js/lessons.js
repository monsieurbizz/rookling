/* Lesson content. Step kinds:
   info                      read, then continue
   tap   {sq}                tap a square
   stars {stars, from}       move one piece around to collect every star
   move  {accept|mate}       find a move; wrong answers are explained by the coach */
(function (root) {
'use strict';
const L = [];
const G = (group, id, title, sub, steps) => L.push({ group, id, title, sub, steps });
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

G('The rules', 'board', 'The board', 'Squares have names', [
  { fen: START, text: 'Chess is played on 64 squares. White always moves first, then the players take turns. You win by trapping the enemy king, which is called [[checkmate]].' },
  { fen: '8/8/8/8/8/8/8/8 w - - 0 1', marks: ['e2', 'e4'], text: 'Every square has a name: a letter for the column and a number for the row. The marked squares are e2 and e4. The letters and numbers are printed along the edge of the board.' },
  { fen: '8/8/8/8/8/8/8/8 w - - 0 1', tap: 'c6', text: 'Your turn. Tap the square c6.' },
  { fen: '8/8/8/8/8/8/8/8 w - - 0 1', tap: 'g3', text: 'Now tap g3.' }]);
G('The rules', 'rook', 'The rook', 'Straight lines', [
  { fen: '8/8/8/8/3R4/8/8/8 w - - 0 1', marks: 'd1 d2 d3 d5 d6 d7 d8 a4 b4 c4 e4 f4 g4 h4'.split(' '), text: 'The rook moves in straight lines, as far as it likes: up, down, left or right. It cannot jump over other pieces.' },
  { fen: '8/8/8/8/8/8/8/R7 w - - 0 1', from: 'a1', stars: ['a5', 'e5', 'e2'], text: 'Collect every star with the rook.' }]);
G('The rules', 'bishop', 'The bishop', 'Diagonals', [
  { fen: '8/8/8/8/3B4/8/8/8 w - - 0 1', marks: 'a1 b2 c3 e5 f6 g7 h8 a7 b6 c5 e3 f2 g1'.split(' '), text: 'The bishop moves diagonally, as far as it likes. A bishop that starts on a dark square stays on dark squares for the whole game.' },
  { fen: '8/8/8/8/8/8/8/2B5 w - - 0 1', from: 'c1', stars: ['f4', 'c7', 'a5'], text: 'Collect every star with the bishop.' }]);
G('The rules', 'queen', 'The queen', 'Rook and bishop in one', [
  { fen: '8/8/8/8/3Q4/8/8/8 w - - 0 1', marks: 'd1 d2 d3 d5 d6 d7 d8 a4 b4 c4 e4 f4 g4 h4 a1 b2 c3 e5 f6 g7 h8 a7 b6 c5 e3 f2 g1'.split(' '), text: 'The queen is the strongest piece. She moves like a rook and a bishop combined: straight or diagonal, any distance.' },
  { fen: '8/8/8/8/8/8/8/3Q4 w - - 0 1', from: 'd1', stars: ['d5', 'g8', 'g3'], text: 'Collect every star with the queen.' }]);
G('The rules', 'king', 'The king', 'One step at a time', [
  { fen: '8/8/8/8/3K4/8/8/8 w - - 0 1', marks: 'c3 c4 c5 d3 d5 e3 e4 e5'.split(' '), text: 'The king moves one square in any direction. He is your most important piece: if he is trapped, you lose. He may never step onto a square that an enemy piece attacks.' },
  { fen: '8/8/8/8/8/8/8/4K3 w - - 0 1', from: 'e1', stars: ['f2', 'g3', 'g4'], text: 'Walk the king to every star.' }]);
G('The rules', 'knight', 'The knight', 'The jumper', [
  { fen: '8/8/8/8/3N4/8/8/8 w - - 0 1', marks: 'b3 b5 c2 c6 e2 e6 f3 f5'.split(' '), text: 'The knight moves in an L: two squares one way, then one square to the side. It is the only piece that can jump over others.' },
  { fen: '8/8/8/8/3N4/8/8/8 w - - 0 1', marks: 'b3 b5 c2 c6 e2 e6 f3 f5'.split(' '), text: 'A useful trick: a knight always lands on the opposite colour. From a dark square it can only reach light squares.' },
  { fen: '8/8/8/8/8/8/5PPP/6N1 w - - 0 1', from: 'g1', stars: ['f3', 'd4', 'f5'], text: 'Collect every star with the knight. The pawns are not in its way.' }]);
G('The rules', 'pawn', 'The pawn', 'Small but important', [
  { fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', marks: ['e3', 'e4'], text: 'Pawns move straight forward, one square at a time. On its very first move a pawn may go two squares. Pawns never move backwards.' },
  { fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', accept: ['e2e4'], text: 'Move the pawn two squares forward.' },
  { fen: '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', accept: ['e4d5'], text: 'Pawns capture differently: one square diagonally forward. Capture the black pawn.' },
  { fen: '4k3/8/8/4p3/4P3/8/8/4K3 w - - 0 1', text: 'Because pawns only capture diagonally, two pawns facing each other are stuck.' }]);
G('The rules', 'promotion', 'Promotion', 'A pawn becomes a queen', [
  { fen: '8/P6k/8/8/8/8/8/K7 w - - 0 1', text: 'A pawn that reaches the far end of the board turns into another piece. You may choose a queen, rook, bishop or knight. A queen is nearly always best.' },
  { fen: '8/P6k/8/8/8/8/8/K7 w - - 0 1', accept: ['a7a8q'], text: 'Promote your pawn to a queen.' }]);
G('The rules', 'values', 'What pieces are worth', 'Good and bad trades', [
  { fen: START, text: 'Players count pieces in points:\n• Pawn 1\n• Knight 3\n• Bishop 3\n• Rook 5\n• Queen 9\nThe king has no number, because losing him loses the game.' },
  { fen: '6k1/5pp1/3n3p/8/3R3q/7P/5PP1/6K1 w - - 0 1', accept: ['d4h4'], text: 'Your rook can take two different pieces, and nothing protects either of them. Take the more valuable one.' },
  { fen: '6k1/5ppp/2p5/3p4/8/8/3R1PPP/6K1 w - - 0 1', arrows: [['c6', 'd5']], text: 'Before you capture, check what happens next. Taking the d5 pawn (1) with your rook (5) looks free, but the c6 pawn would take your rook. That is a bad trade.' }]);
G('King safety', 'check', 'Check', 'Three ways to escape', [
  { fen: '4r1k1/8/8/8/8/8/8/4K3 w - - 0 1', arrows: [['e8', 'e1']], text: 'When a king is attacked, it is in [[check]] and must get out of it at once. There are three ways:\n• Capture the attacker\n• Block the line\n• Move the king' },
  { fen: '4r1k1/8/8/1B6/8/8/8/4K3 w - - 0 1', accept: ['b5e8'], text: 'You are in check from the rook. Get out of it by capturing the attacker.' },
  { fen: '4r1k1/5ppp/8/8/8/8/3P1P2/3QKB2 w - - 0 1', accept: ['f1e2'], text: 'Now you cannot capture the rook and the king has no free square. Block the check with the right piece.' }]);
G('King safety', 'checkmate', 'Checkmate', 'How to win', [
  { fen: 'R5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1', arrows: [['a8', 'g8']], text: '[[Checkmate]] is a check with no escape. Here the rook attacks the king along the top row. The king cannot step forward because his own pawns are in the way.' },
  { fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', mate: true, text: 'Give checkmate in one move.' },
  { fen: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', mate: true, text: 'Give checkmate with the queen. Your king can protect her, so she may go right next to the enemy king.' }]);
G('King safety', 'stalemate', 'Stalemate', 'The accidental draw', [
  { fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', text: 'It is black\'s turn. The king is not in check, but he has no legal move. That is [[stalemate]], and the game is a draw even though white is far ahead.' },
  { fen: '7k/8/6K1/5Q2/8/8/8/8 w - - 0 1', mate: true, text: 'Win this game with checkmate. Be careful not to give stalemate.' }]);
G('King safety', 'castling', 'Castling', 'Hide your king', [
  { fen: 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 1', marks: ['e1', 'g1', 'h1', 'f1'], text: 'Castling is the only move with two pieces. The king moves two squares towards a rook, and the rook jumps to his other side. It tucks the king away and brings the rook into play.' },
  { fen: 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 1', text: 'You may castle only if:\n• The king and that rook have not moved yet\n• Nothing stands between them\n• The king is not in check, and does not pass through or land on an attacked square' },
  { fen: 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 1', accept: ['e1g1'], text: 'Castle kingside: move the king two squares to the right.' }]);
G('King safety', 'enpassant', 'En passant', 'The strangest rule', [
  { fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', arrows: [['d7', 'd5']], text: 'Black just moved a pawn two squares and landed right beside yours. For this one turn only, you may capture it as if it had moved a single square. This is called [[en passant]].' },
  { fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', accept: ['e5d6'], text: 'Capture en passant: move your pawn diagonally to d6.' }]);
G('King safety', 'draws', 'Other draws', 'When nobody wins', [
  { fen: '4k3/8/8/8/8/8/8/3BK3 w - - 0 1', text: 'Besides stalemate, a game is drawn when:\n• Neither side has enough pieces to checkmate, as here\n• The same position occurs three times\n• 50 moves each go by with no capture and no pawn move\n• Both players agree\nIn this app, the first three end the game by themselves.' }]);
G('Tactics', 'hanging', 'Free pieces', 'Spot what is unprotected', [
  { fen: '6k1/5ppp/8/3n4/8/8/3R1PPP/6K1 w - - 0 1', text: 'Most beginner games are decided by pieces left unprotected. These are called [[hanging piece|hanging pieces]]. On every turn, look at each enemy piece and ask: what protects it?' },
  { fen: '6k1/5ppp/8/3n4/8/8/3R1PPP/6K1 w - - 0 1', accept: ['d2d5'], text: 'One black piece has no protection. Take it.' },
  { fen: '3r2k1/5ppp/2p5/3n4/8/8/3R1PPP/3R2K1 w - - 0 1', arrows: [['d2', 'd5'], ['c6', 'd5'], ['d8', 'd5']], text: 'When a piece is protected, count. You attack d5 twice and black defends it twice, so the first capture loses your rook for a knight. Also compare the values, not only the count.' }]);
G('Tactics', 'fork', 'The fork', 'Two targets at once', [
  { fen: 'r3k3/2N5/8/8/8/8/5PPP/6K1 b - - 0 1', arrows: [['c7', 'e8'], ['c7', 'a8']], text: 'A [[fork]] is one piece attacking two things at the same time. Your opponent can only save one of them. Knights are very good at this.' },
  { fen: 'r3k3/8/8/1N6/8/8/5PPP/6K1 w - - 0 1', accept: ['b5c7'], text: 'Find the knight move that attacks the king and the rook together.' },
  { fen: '4k3/8/8/2r1n3/8/3PP3/8/7K w - - 0 1', accept: ['d3d4'], text: 'Pawns can fork too. Attack two pieces with one pawn move.' }]);
G('Tactics', 'pin', 'The pin', 'Frozen in place', [
  { fen: '4k3/8/8/4n3/8/8/5PPP/4R1K1 b - - 0 1', arrows: [['e1', 'e8']], text: 'A [[pin]] freezes a piece because something more valuable stands behind it. This knight may not move at all, since that would expose the king to the rook.' },
  { fen: '4k3/8/8/4n3/8/8/5PPP/R5K1 w - - 0 1', accept: ['a1e1'], text: 'Pin the knight to its king.' }]);
G('Tactics', 'skewer', 'The skewer', 'A pin in reverse', [
  { fen: '8/8/8/R3k2q/8/8/5PP1/6K1 b - - 0 1', arrows: [['a5', 'e5'], ['e5', 'h5']], text: 'In a [[skewer]] the more valuable piece is in front. It has to move, and then you take what was behind it.' },
  { fen: '8/8/8/4k2q/8/8/5PP1/R5K1 w - - 0 1', accept: ['a1a5'], text: 'The black king and queen are on the same row. Skewer them.' }]);
G('Tactics', 'discovered', 'Discovered attack', 'Step aside', [
  { fen: '3qk3/8/8/8/8/3B4/5PPP/3R2K1 w - - 0 1', arrows: [['d1', 'd8']], text: 'Your bishop is standing in front of your rook. If it steps aside, the rook attacks the queen. That is a [[discovered attack]]. It is strongest when the piece that moves makes a threat of its own.' },
  { fen: '3qk3/8/8/8/8/3B4/5PPP/3R2K1 w - - 0 1', accept: ['d3b5', 'd3g6'], text: 'Move the bishop with check, so black has no time to save the queen.' }]);
G('Tactics', 'defender', 'Remove the defender', 'Take away the support', [
  { fen: '6k1/5ppp/5n2/3b4/8/2B5/5PPP/3R2K1 w - - 0 1', arrows: [['f6', 'd5']], text: 'The bishop on d5 is only safe because the knight protects it. If that knight disappears, the bishop is free. This is called [[removing the defender]].' },
  { fen: '6k1/5ppp/5n2/3b4/8/2B5/5PPP/3R2K1 w - - 0 1', accept: ['c3f6'], text: 'Remove the defender.' }]);
G('Tactics', 'backrank', 'The back rank', 'Trapped behind pawns', [
  { fen: '3r2k1/5ppp/8/8/8/8/5PPP/3RR1K1 w - - 0 1', mate: true, text: 'A castled king can be trapped behind his own pawns. This is the [[back rank]] weakness. Finish the game in one move.' },
  { fen: '6k1/5ppp/8/8/8/7P/5PP1/R5K1 w - - 0 1', marks: ['h2'], text: 'To protect yourself, push a pawn in front of your king one square when you have time. It gives him a way out.' }]);
G('Playing a game', 'opening', 'How to start', 'Three simple goals', [
  { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', marks: ['d4', 'e4', 'd5', 'e5'], text: 'First goal: take space in the centre. Pieces in the middle reach more squares, so a central pawn move is a good start.' },
  { fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', text: 'Second goal: bring out your knights and bishops. Try not to move the same piece twice early on, and keep the queen at home at first, because she is easily chased.' },
  { fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', accept: ['e1g1'], text: 'Third goal: get your king safe. Castle now.' }]);
G('Playing a game', 'thinking', 'How to think', 'A routine for every move', [
  { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', text: 'Before each move, ask three questions:\n• What is my opponent threatening?\n• Do I have a check, a capture or a threat?\n• After my move, can anything of mine be taken?\nTo help with the first one, tap any of your opponent\'s pieces to see where it could go.' },
  { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', mate: true, text: 'Try it here. Look at your checks and captures. One of them ends the game.' }]);
G('Playing a game', 'endgame', 'Finishing the game', 'King and rook', [
  { fen: '4k3/8/4K3/8/8/8/8/7R w - - 0 1', text: 'With a king and rook against a lone king, push him to the edge. Use your king to guard the squares in front of him, then check along the edge.' },
  { fen: '4k3/8/4K3/8/8/8/8/7R w - - 0 1', mate: true, text: 'Everything is ready. Give checkmate.' },
  { fen: '4k3/8/8/8/4P3/4K3/8/8 w - - 0 1', arrows: [['e3', 'd4']], text: 'With only pawns left, the king becomes a fighter. Walk him in front of your pawn to clear the road, instead of pushing the pawn alone.' }]);

const GLOSSARY = {
  'check': ['Check', 'The king is attacked. The player must get out of it straight away by capturing the attacker, blocking the line, or moving the king.'],
  'checkmate': ['Checkmate', 'The king is in check and there is no way to escape. The game is over.'],
  'stalemate': ['Stalemate', 'The player to move is not in check but has no legal move. The game is a draw.'],
  'fork': ['Fork', 'One piece attacks two or more things at once. Usually only one can be saved.'],
  'pin': ['Pin', 'A piece cannot move, or should not, because a more valuable piece behind it would be exposed.'],
  'skewer': ['Skewer', 'Like a pin the other way round. The valuable piece is in front, and when it moves you take the one behind.'],
  'discovered attack': ['Discovered attack', 'A piece moves out of the way and opens the line for another piece behind it.'],
  'double check': ['Double check', 'Two pieces give check at once. The king has to move, because you cannot capture or block both.'],
  'hanging piece': ['Hanging piece', 'A piece that can be taken for free, because nothing protects it.'],
  'removing the defender': ['Removing the defender', 'You capture or chase away the piece that was protecting something else.'],
  'sacrifice': ['Sacrifice', 'Giving up material on purpose to get something better, such as checkmate or more material back.'],
  'promotion': ['Promotion', 'A pawn that reaches the far end becomes a queen, rook, bishop or knight.'],
  'piece values': ['Piece values', 'Pawn 1, knight 3, bishop 3, rook 5, queen 9. Use them to judge whether a trade is good for you.'],
  'quiet move': ['Quiet move', 'A strong move that is not a check, a capture or a direct threat.'],
  'back rank': ['Back rank', 'The row where a side starts its pieces. A king stuck there behind his own pawns can be checkmated by a rook or queen.'],
  'en passant': ['En passant', 'A special pawn capture, allowed only right after an enemy pawn moves two squares and lands beside yours.'],
  'move codes': ['Move codes', 'A short way to write moves. N is knight, B bishop, R rook, Q queen and K king. A pawn has no letter. x means takes, + is check and # is checkmate. So Nxf6 means the knight takes on f6.'],
  'material': ['Material', 'The total value of the pieces a side has left. Winning material means taking more than you give up.'],
  'checks, captures, threats': ['Checks, captures, threats', 'Look at these moves first. They force your opponent to react, so they are the easiest to calculate and often the strongest.']
};

const THEMES = [
  ['Winning material', [
    ['hangingPiece', 'Free pieces', 'Take something that is not protected', 'hanging'],
    ['fork', 'Fork', 'Attack two things at once', 'fork'],
    ['pin', 'Pin', 'Freeze a piece in place', 'pin'],
    ['skewer', 'Skewer', 'Hit the piece in front, win the one behind', 'skewer'],
    ['discoveredAttack', 'Discovered attack', 'Step aside and open a line', 'discovered'],
    ['capturingDefender', 'Remove the defender', 'Take away the support', 'defender'],
    ['deflection', 'Deflection', 'Drag a defender away from its job'],
    ['attraction', 'Attraction', 'Lure a piece onto a bad square'],
    ['trappedPiece', 'Trapped piece', 'Catch a piece with nowhere to go'],
    ['intermezzo', 'In-between move', 'Play something stronger before taking back']]],
  ['Checkmate', [
    ['mateIn1', 'Checkmate in 1', 'Finish it now', 'checkmate'],
    ['mateIn2', 'Checkmate in 2', 'See one move further'],
    ['mateIn3', 'Checkmate in 3', 'Calculate a short line'],
    ['backRankMate', 'Back rank', 'Trap the king behind his pawns', 'backrank'],
    ['smotheredMate', 'Smothered', 'A knight mates a boxed-in king'],
    ['doubleCheck', 'Double check', 'Two checks at once']]],
  ['Deeper ideas', [
    ['sacrifice', 'Sacrifice', 'Give something to get more'],
    ['quietMove', 'Quiet move', 'Strong without check or capture'],
    ['defensiveMove', 'Defence', 'Find the move that holds'],
    ['promotion', 'Promotion', 'Turn a pawn into a queen', 'promotion'],
    ['endgame', 'Endgame', 'Few pieces, precise play', 'endgame'],
    ['zugzwang', 'Zugzwang', 'Every move makes it worse']]]
];
const THEME_INFO = {
  deflection: 'You force a defending piece to leave the square or line it was guarding.',
  attraction: 'You give something up to pull a piece, often the king, onto a square where it can be hit.',
  trappedPiece: 'A piece has no safe square left, so it can be won even though it is not captured right away.',
  intermezzo: 'Instead of recapturing at once, you first play a move that your opponent must answer.',
  zugzwang: 'Your opponent would be fine if they could pass, but every legal move makes things worse.',
  defensiveMove: 'You are under pressure, and one precise move keeps you safe or keeps your advantage.',
  endgame: 'With few pieces left, active kings and passed pawns decide the game.',
  backRankMate: 'A rook or queen mates along the edge, because the king is stuck behind his own pawns.',
  smotheredMate: 'A knight gives checkmate while the king is completely surrounded by his own pieces.',
  mateIn1: 'One move ends the game. Check every check you have.',
  mateIn2: 'First a move that leaves few replies, then checkmate.',
  mateIn3: 'Look for forcing checks, and follow each reply to the end.',
  hangingPiece: GLOSSARY['hanging piece'][1], fork: GLOSSARY.fork[1], pin: GLOSSARY.pin[1], skewer: GLOSSARY.skewer[1],
  discoveredAttack: GLOSSARY['discovered attack'][1], doubleCheck: GLOSSARY['double check'][1], capturingDefender: GLOSSARY['removing the defender'][1],
  sacrifice: GLOSSARY.sacrifice[1], quietMove: GLOSSARY['quiet move'][1], promotion: GLOSSARY.promotion[1]
};
const api = { LESSONS: L, GLOSSARY, THEMES, THEME_INFO };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Lessons = api;
})(typeof self !== 'undefined' ? self : this);
