#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { Chess, Square } from "chess.js";
import { spawn, ChildProcess } from "child_process";
import { EventEmitter } from "events";

// Stockfish Engine wrapper
class StockfishEngine extends EventEmitter {
  private process: ChildProcess | null = null;
  private isReady: boolean = false;
  private outputBuffer: string = "";

  async init(): Promise<boolean> {
    return new Promise((resolve) => {
      try {
        // Try to spawn stockfish from system PATH
        this.process = spawn("stockfish", [], {
          stdio: ["pipe", "pipe", "pipe"],
        });

        this.process.stdout?.on("data", (data: Buffer) => {
          this.outputBuffer += data.toString();
          this.emit("data", data.toString());
        });

        this.process.stderr?.on("data", (data: Buffer) => {
          console.error("Stockfish stderr:", data.toString());
        });

        this.process.on("error", (err) => {
          console.error("Failed to start Stockfish:", err.message);
          this.isReady = false;
          resolve(false);
        });

        this.process.on("close", () => {
          this.isReady = false;
        });

        // Send UCI command and wait for uciok
        this.send("uci");

        const timeout = setTimeout(() => {
          resolve(false);
        }, 5000);

        const checkReady = () => {
          if (this.outputBuffer.includes("uciok")) {
            clearTimeout(timeout);
            this.isReady = true;
            this.send("isready");
            resolve(true);
          } else {
            setTimeout(checkReady, 100);
          }
        };
        checkReady();
      } catch (error) {
        resolve(false);
      }
    });
  }

  send(command: string): void {
    if (this.process?.stdin) {
      this.process.stdin.write(command + "\n");
    }
  }

  async getBestMove(fen: string, depth: number = 15, timeMs: number = 2000): Promise<AnalysisResult> {
    return new Promise((resolve) => {
      if (!this.isReady || !this.process) {
        resolve({
          bestMove: null,
          evaluation: null,
          depth: 0,
          pv: [],
          error: "Stockfish không khả dụng. Vui lòng cài đặt Stockfish trên máy tính.",
        });
        return;
      }

      this.outputBuffer = "";
      this.send(`position fen ${fen}`);
      this.send(`go depth ${depth} movetime ${timeMs}`);

      let bestMove: string | null = null;
      let evaluation: number | null = null;
      let pvLine: string[] = [];
      let currentDepth = 0;

      const timeout = setTimeout(() => {
        resolve({
          bestMove,
          evaluation,
          depth: currentDepth,
          pv: pvLine,
        });
      }, timeMs + 1000);

      const dataHandler = (data: string) => {
        const lines = data.split("\n");
        for (const line of lines) {
          // Parse depth info
          const depthMatch = line.match(/depth (\d+)/);
          if (depthMatch) {
            currentDepth = parseInt(depthMatch[1]);
          }

          // Parse evaluation
          const scoreMatch = line.match(/score (cp|mate) (-?\d+)/);
          if (scoreMatch) {
            if (scoreMatch[1] === "cp") {
              evaluation = parseInt(scoreMatch[2]) / 100;
            } else {
              // Mate score
              const mateIn = parseInt(scoreMatch[2]);
              evaluation = mateIn > 0 ? 100 : -100;
            }
          }

          // Parse PV line
          const pvMatch = line.match(/pv (.+)/);
          if (pvMatch) {
            pvLine = pvMatch[1].trim().split(" ");
          }

          // Check for bestmove
          const bestMoveMatch = line.match(/bestmove (\S+)/);
          if (bestMoveMatch) {
            bestMove = bestMoveMatch[1];
            clearTimeout(timeout);
            this.removeListener("data", dataHandler);
            resolve({
              bestMove,
              evaluation,
              depth: currentDepth,
              pv: pvLine,
            });
            return;
          }
        }
      };

      this.on("data", dataHandler);
    });
  }

  async getTopMoves(fen: string, numMoves: number = 5, depth: number = 15): Promise<MoveAnalysis[]> {
    return new Promise((resolve) => {
      if (!this.isReady || !this.process) {
        resolve([]);
        return;
      }

      this.outputBuffer = "";
      this.send("setoption name MultiPV value " + numMoves);
      this.send(`position fen ${fen}`);
      this.send(`go depth ${depth}`);

      const moves: Map<number, MoveAnalysis> = new Map();

      const timeout = setTimeout(() => {
        this.send("setoption name MultiPV value 1");
        resolve(Array.from(moves.values()).sort((a, b) => b.evaluation - a.evaluation));
      }, 5000);

      const dataHandler = (data: string) => {
        const lines = data.split("\n");
        for (const line of lines) {
          // Parse multipv info
          const pvNumMatch = line.match(/multipv (\d+)/);
          const scoreMatch = line.match(/score (cp|mate) (-?\d+)/);
          const pvMatch = line.match(/pv (\S+)/);
          const depthMatch = line.match(/depth (\d+)/);

          if (pvNumMatch && scoreMatch && pvMatch && depthMatch) {
            const pvNum = parseInt(pvNumMatch[1]);
            let evaluation = 0;
            if (scoreMatch[1] === "cp") {
              evaluation = parseInt(scoreMatch[2]) / 100;
            } else {
              const mateIn = parseInt(scoreMatch[2]);
              evaluation = mateIn > 0 ? 100 : -100;
            }

            moves.set(pvNum, {
              move: pvMatch[1],
              evaluation,
              depth: parseInt(depthMatch[1]),
            });
          }

          if (line.includes("bestmove")) {
            clearTimeout(timeout);
            this.removeListener("data", dataHandler);
            this.send("setoption name MultiPV value 1");
            resolve(Array.from(moves.values()).sort((a, b) => b.evaluation - a.evaluation));
            return;
          }
        }
      };

      this.on("data", dataHandler);
    });
  }

  quit(): void {
    if (this.process) {
      this.send("quit");
      this.process.kill();
    }
  }
}

interface AnalysisResult {
  bestMove: string | null;
  evaluation: number | null;
  depth: number;
  pv: string[];
  error?: string;
}

interface MoveAnalysis {
  move: string;
  evaluation: number;
  depth: number;
}

// Convert UCI move to SAN notation
function uciToSan(chess: Chess, uciMove: string): string {
  const from = uciMove.substring(0, 2) as Square;
  const to = uciMove.substring(2, 4) as Square;
  const promotion = uciMove.length > 4 ? uciMove[4] : undefined;

  try {
    const move = chess.move({ from, to, promotion });
    const san = move.san;
    chess.undo();
    return san;
  } catch {
    return uciMove;
  }
}

// Format evaluation for display
function formatEvaluation(eval_score: number | null, turn: "w" | "b"): string {
  if (eval_score === null) return "N/A";

  // Adjust evaluation based on whose turn it is
  const adjustedEval = turn === "b" ? -eval_score : eval_score;

  if (Math.abs(adjustedEval) >= 100) {
    return adjustedEval > 0 ? "Chiến thắng (Mate)" : "Thua (Mate)";
  }

  const sign = adjustedEval >= 0 ? "+" : "";
  return `${sign}${adjustedEval.toFixed(2)}`;
}

// Get position assessment
function getPositionAssessment(eval_score: number | null): string {
  if (eval_score === null) return "Không thể đánh giá";

  const absEval = Math.abs(eval_score);

  if (absEval >= 100) return eval_score > 0 ? "Trắng chiến thắng" : "Đen chiến thắng";
  if (absEval >= 3) return eval_score > 0 ? "Trắng lợi thế rõ rệt" : "Đen lợi thế rõ rệt";
  if (absEval >= 1.5) return eval_score > 0 ? "Trắng lợi thế nhẹ" : "Đen lợi thế nhẹ";
  if (absEval >= 0.5) return eval_score > 0 ? "Trắng hơi tốt hơn" : "Đen hơi tốt hơn";
  return "Thế cờ cân bằng";
}

// Define tools
const tools: Tool[] = [
  {
    name: "analyze_position",
    description: "Phân tích vị trí bàn cờ từ FEN notation và đưa ra đánh giá chi tiết",
    inputSchema: {
      type: "object",
      properties: {
        fen: {
          type: "string",
          description: "FEN notation của vị trí bàn cờ (ví dụ: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')",
        },
        depth: {
          type: "number",
          description: "Độ sâu phân tích (mặc định: 15, tối đa: 25)",
          default: 15,
        },
      },
      required: ["fen"],
    },
  },
  {
    name: "get_best_move",
    description: "Lấy nước đi tốt nhất cho vị trí bàn cờ hiện tại",
    inputSchema: {
      type: "object",
      properties: {
        fen: {
          type: "string",
          description: "FEN notation của vị trí bàn cờ",
        },
        depth: {
          type: "number",
          description: "Độ sâu phân tích (mặc định: 15)",
          default: 15,
        },
      },
      required: ["fen"],
    },
  },
  {
    name: "get_top_moves",
    description: "Lấy danh sách các nước đi tốt nhất (top N) cho vị trí hiện tại",
    inputSchema: {
      type: "object",
      properties: {
        fen: {
          type: "string",
          description: "FEN notation của vị trí bàn cờ",
        },
        num_moves: {
          type: "number",
          description: "Số lượng nước đi muốn xem (mặc định: 5)",
          default: 5,
        },
        depth: {
          type: "number",
          description: "Độ sâu phân tích (mặc định: 15)",
          default: 15,
        },
      },
      required: ["fen"],
    },
  },
  {
    name: "get_legal_moves",
    description: "Lấy tất cả các nước đi hợp lệ cho vị trí hiện tại",
    inputSchema: {
      type: "object",
      properties: {
        fen: {
          type: "string",
          description: "FEN notation của vị trí bàn cờ",
        },
      },
      required: ["fen"],
    },
  },
  {
    name: "evaluate_move",
    description: "Đánh giá một nước đi cụ thể và so sánh với nước đi tốt nhất",
    inputSchema: {
      type: "object",
      properties: {
        fen: {
          type: "string",
          description: "FEN notation của vị trí bàn cờ TRƯỚC KHI đi",
        },
        move: {
          type: "string",
          description: "Nước đi cần đánh giá (SAN notation như 'e4', 'Nf3', 'O-O' hoặc UCI như 'e2e4')",
        },
      },
      required: ["fen", "move"],
    },
  },
  {
    name: "explain_position",
    description: "Giải thích chi tiết về vị trí bàn cờ, bao gồm các yếu tố chiến thuật và chiến lược",
    inputSchema: {
      type: "object",
      properties: {
        fen: {
          type: "string",
          description: "FEN notation của vị trí bàn cờ",
        },
      },
      required: ["fen"],
    },
  },
];

// Main server class
class ChessMCPServer {
  private server: Server;
  private engine: StockfishEngine;
  private engineReady: boolean = false;

  constructor() {
    this.server = new Server(
      {
        name: "chess-move-suggester",
        version: "1.0.0",
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.engine = new StockfishEngine();
    this.setupHandlers();
  }

  private setupHandlers(): void {
    // List tools handler
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools,
    }));

    // Call tool handler
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        switch (name) {
          case "analyze_position":
            return await this.analyzePosition(args as { fen: string; depth?: number });
          case "get_best_move":
            return await this.getBestMove(args as { fen: string; depth?: number });
          case "get_top_moves":
            return await this.getTopMoves(args as { fen: string; num_moves?: number; depth?: number });
          case "get_legal_moves":
            return this.getLegalMoves(args as { fen: string });
          case "evaluate_move":
            return await this.evaluateMove(args as { fen: string; move: string });
          case "explain_position":
            return await this.explainPosition(args as { fen: string });
          default:
            throw new Error(`Unknown tool: ${name}`);
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        return {
          content: [{ type: "text", text: `Lỗi: ${errorMessage}` }],
          isError: true,
        };
      }
    });
  }

  private async analyzePosition(args: { fen: string; depth?: number }) {
    const { fen, depth = 15 } = args;

    // Validate FEN
    const chess = new Chess();
    try {
      chess.load(fen);
    } catch {
      throw new Error("FEN không hợp lệ. Vui lòng kiểm tra lại.");
    }

    const result = await this.engine.getBestMove(fen, Math.min(depth, 25));
    const legalMoves = chess.moves();
    const turn = chess.turn();
    const turnText = turn === "w" ? "Trắng" : "Đen";

    let response = `📊 **PHÂN TÍCH VỊ TRÍ**\n\n`;
    response += `🎯 Lượt đi: ${turnText}\n`;
    response += `📈 Đánh giá: ${formatEvaluation(result.evaluation, turn)}\n`;
    response += `🏆 Nhận định: ${getPositionAssessment(result.evaluation)}\n`;
    response += `🔍 Độ sâu phân tích: ${result.depth}\n`;
    response += `♟️ Số nước đi hợp lệ: ${legalMoves.length}\n\n`;

    if (result.bestMove) {
      const bestMoveSan = uciToSan(chess, result.bestMove);
      response += `✨ **Nước đi tốt nhất:** ${bestMoveSan}\n`;

      if (result.pv.length > 1) {
        response += `📋 **Biến chính:** `;
        const pvChess = new Chess(fen);
        const pvMoves: string[] = [];
        for (const uciMove of result.pv.slice(0, 6)) {
          const san = uciToSan(pvChess, uciMove);
          pvMoves.push(san);
          try {
            const from = uciMove.substring(0, 2) as Square;
            const to = uciMove.substring(2, 4) as Square;
            const promotion = uciMove.length > 4 ? uciMove[4] : undefined;
            pvChess.move({ from, to, promotion });
          } catch {
            break;
          }
        }
        response += pvMoves.join(" → ") + "\n";
      }
    }

    if (result.error) {
      response += `\n⚠️ ${result.error}`;
    }

    // Check game status
    if (chess.isCheckmate()) {
      response += `\n\n🏁 **CHIẾU HẾT!** ${turn === "w" ? "Đen" : "Trắng"} thắng!`;
    } else if (chess.isDraw()) {
      response += `\n\n🤝 **HÒA CỜ**`;
      if (chess.isStalemate()) response += " (Hết nước đi)";
      if (chess.isThreefoldRepetition()) response += " (Lặp 3 lần)";
      if (chess.isInsufficientMaterial()) response += " (Thiếu quân)";
    } else if (chess.isCheck()) {
      response += `\n\n⚠️ **CHIẾU!** ${turnText} đang bị chiếu.`;
    }

    return {
      content: [{ type: "text", text: response }],
    };
  }

  private async getBestMove(args: { fen: string; depth?: number }) {
    const { fen, depth = 15 } = args;

    const chess = new Chess();
    try {
      chess.load(fen);
    } catch {
      throw new Error("FEN không hợp lệ");
    }

    if (chess.isGameOver()) {
      return {
        content: [{ type: "text", text: "Ván cờ đã kết thúc!" }],
      };
    }

    const result = await this.engine.getBestMove(fen, Math.min(depth, 25));

    if (!result.bestMove) {
      return {
        content: [{ type: "text", text: result.error || "Không tìm được nước đi" }],
      };
    }

    const bestMoveSan = uciToSan(chess, result.bestMove);
    const turn = chess.turn();

    let response = `🎯 **NƯỚC ĐI TỐT NHẤT**\n\n`;
    response += `♟️ Nước đi: **${bestMoveSan}**\n`;
    response += `📈 Đánh giá sau khi đi: ${formatEvaluation(result.evaluation, turn)}\n`;
    response += `🔍 Độ sâu: ${result.depth}\n`;

    // Explain the move
    const piece = chess.get(result.bestMove.substring(0, 2) as Square);
    if (piece) {
      const pieceNames: { [key: string]: string } = {
        p: "Tốt", r: "Xe", n: "Mã", b: "Tượng", q: "Hậu", k: "Vua"
      };
      response += `\n📝 Di chuyển ${pieceNames[piece.type]} từ ${result.bestMove.substring(0, 2)} đến ${result.bestMove.substring(2, 4)}`;
    }

    return {
      content: [{ type: "text", text: response }],
    };
  }

  private async getTopMoves(args: { fen: string; num_moves?: number; depth?: number }) {
    const { fen, num_moves = 5, depth = 15 } = args;

    const chess = new Chess();
    try {
      chess.load(fen);
    } catch {
      throw new Error("FEN không hợp lệ");
    }

    const moves = await this.engine.getTopMoves(fen, Math.min(num_moves, 10), Math.min(depth, 20));
    const turn = chess.turn();

    let response = `📋 **TOP ${num_moves} NƯỚC ĐI TỐT NHẤT**\n\n`;

    if (moves.length === 0) {
      response += "Không thể phân tích. Stockfish có thể chưa được cài đặt.\n";
      response += "\nCác nước đi hợp lệ: " + chess.moves().slice(0, 10).join(", ");
    } else {
      moves.forEach((move, index) => {
        const san = uciToSan(chess, move.move);
        const emoji = index === 0 ? "🥇" : index === 1 ? "🥈" : index === 2 ? "🥉" : "▫️";
        response += `${emoji} **${san}** - Eval: ${formatEvaluation(move.evaluation, turn)}\n`;
      });
    }

    return {
      content: [{ type: "text", text: response }],
    };
  }

  private getLegalMoves(args: { fen: string }) {
    const { fen } = args;

    const chess = new Chess();
    try {
      chess.load(fen);
    } catch {
      throw new Error("FEN không hợp lệ");
    }

    const moves = chess.moves({ verbose: true });
    const turn = chess.turn();
    const turnText = turn === "w" ? "Trắng" : "Đen";

    let response = `♟️ **CÁC NƯỚC ĐI HỢP LỆ** (${turnText})\n\n`;
    response += `Tổng: ${moves.length} nước đi\n\n`;

    // Group moves by piece
    const pieceGroups: { [key: string]: string[] } = {};
    const pieceNames: { [key: string]: string } = {
      p: "Tốt", r: "Xe", n: "Mã", b: "Tượng", q: "Hậu", k: "Vua"
    };

    moves.forEach((move) => {
      const pieceName = pieceNames[move.piece];
      if (!pieceGroups[pieceName]) {
        pieceGroups[pieceName] = [];
      }
      pieceGroups[pieceName].push(move.san);
    });

    for (const [piece, pieceMoves] of Object.entries(pieceGroups)) {
      response += `**${piece}:** ${pieceMoves.join(", ")}\n`;
    }

    return {
      content: [{ type: "text", text: response }],
    };
  }

  private async evaluateMove(args: { fen: string; move: string }) {
    const { fen, move } = args;

    const chess = new Chess();
    try {
      chess.load(fen);
    } catch {
      throw new Error("FEN không hợp lệ");
    }

    // Try to make the move
    let madeMove;
    try {
      madeMove = chess.move(move);
    } catch {
      throw new Error(`Nước đi '${move}' không hợp lệ cho vị trí này`);
    }

    // Get position evaluation after the move
    const newFen = chess.fen();
    chess.undo();
    const turn = chess.turn();

    // Get best move for comparison
    const bestResult = await this.engine.getBestMove(fen);
    const afterMoveResult = await this.engine.getBestMove(newFen);

    let response = `🔍 **ĐÁNH GIÁ NƯỚC ĐI: ${madeMove.san}**\n\n`;

    // Compare with best move
    if (bestResult.bestMove) {
      const bestMoveSan = uciToSan(chess, bestResult.bestMove);
      const isBestMove = bestMoveSan === madeMove.san;

      if (isBestMove) {
        response += `✅ **Đây là nước đi tốt nhất!**\n`;
      } else {
        response += `📊 Nước đi tốt nhất: **${bestMoveSan}**\n`;

        // Calculate eval difference
        if (bestResult.evaluation !== null && afterMoveResult.evaluation !== null) {
          // afterMoveResult is from opponent's perspective, so negate it
          const moveEval = -afterMoveResult.evaluation;
          const diff = bestResult.evaluation - moveEval;

          if (diff < 0.3) {
            response += `✅ Nước đi này gần như tốt bằng nước tốt nhất\n`;
          } else if (diff < 1) {
            response += `⚠️ Nước đi này hơi kém (mất ${diff.toFixed(2)} điểm)\n`;
          } else if (diff < 2) {
            response += `❌ Nước đi này là sai lầm (mất ${diff.toFixed(2)} điểm)\n`;
          } else {
            response += `💥 Nước đi này là sai lầm nghiêm trọng! (mất ${diff.toFixed(2)} điểm)\n`;
          }
        }
      }
    }

    response += `\n📈 Đánh giá sau nước đi: ${formatEvaluation(afterMoveResult.evaluation ? -afterMoveResult.evaluation : null, turn)}`;

    // Add move description
    const pieceNames: { [key: string]: string } = {
      p: "Tốt", r: "Xe", n: "Mã", b: "Tượng", q: "Hậu", k: "Vua"
    };
    response += `\n\n📝 **Chi tiết:**\n`;
    response += `- Quân: ${pieceNames[madeMove.piece]}\n`;
    response += `- Từ: ${madeMove.from} → Đến: ${madeMove.to}\n`;
    if (madeMove.captured) {
      response += `- Ăn: ${pieceNames[madeMove.captured]}\n`;
    }
    if (madeMove.promotion) {
      response += `- Phong cấp thành: ${pieceNames[madeMove.promotion]}\n`;
    }
    if (madeMove.san.includes("+")) {
      response += `- ⚠️ Chiếu!\n`;
    }
    if (madeMove.san.includes("#")) {
      response += `- 🏆 Chiếu hết!\n`;
    }

    return {
      content: [{ type: "text", text: response }],
    };
  }

  private async explainPosition(args: { fen: string }) {
    const { fen } = args;

    const chess = new Chess();
    try {
      chess.load(fen);
    } catch {
      throw new Error("FEN không hợp lệ");
    }

    const result = await this.engine.getBestMove(fen);
    const turn = chess.turn();
    const turnText = turn === "w" ? "Trắng" : "Đen";

    let response = `📖 **PHÂN TÍCH CHI TIẾT VỊ TRÍ**\n\n`;

    // Basic info
    response += `**1. Thông tin cơ bản:**\n`;
    response += `- Lượt đi: ${turnText}\n`;
    response += `- Đánh giá: ${formatEvaluation(result.evaluation, turn)}\n`;
    response += `- Nhận định: ${getPositionAssessment(result.evaluation)}\n\n`;

    // Material count
    const board = chess.board();
    const material = { w: 0, b: 0 };
    const pieces = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
    const pieceValues: { [key: string]: number } = { p: 1, n: 3, b: 3, r: 5, q: 9 };

    board.forEach((row) => {
      row.forEach((square) => {
        if (square && square.type !== "k") {
          material[square.color] += pieceValues[square.type];
          pieces[square.color][square.type as keyof typeof pieces.w]++;
        }
      });
    });

    response += `**2. Quân cờ:**\n`;
    response += `- Trắng (${material.w} điểm): `;
    response += `${pieces.w.q}H ${pieces.w.r}X ${pieces.w.b}T ${pieces.w.n}M ${pieces.w.p}Tốt\n`;
    response += `- Đen (${material.b} điểm): `;
    response += `${pieces.b.q}H ${pieces.b.r}X ${pieces.b.b}T ${pieces.b.n}M ${pieces.b.p}Tốt\n`;

    const materialDiff = material.w - material.b;
    if (materialDiff > 0) {
      response += `- Trắng hơn ${materialDiff} điểm quân\n`;
    } else if (materialDiff < 0) {
      response += `- Đen hơn ${-materialDiff} điểm quân\n`;
    } else {
      response += `- Cân bằng quân\n`;
    }
    response += `\n`;

    // Check status
    response += `**3. Trạng thái:**\n`;
    if (chess.isCheckmate()) {
      response += `- 🏁 CHIẾU HẾT! ${turn === "w" ? "Đen" : "Trắng"} thắng!\n`;
    } else if (chess.isCheck()) {
      response += `- ⚠️ ${turnText} đang bị chiếu!\n`;
    } else if (chess.isDraw()) {
      response += `- 🤝 Ván cờ hòa\n`;
    } else {
      response += `- Ván cờ đang tiếp tục\n`;
    }

    // Castling rights
    const fenParts = fen.split(" ");
    const castling = fenParts[2] || "-";
    response += `\n**4. Quyền nhập thành:**\n`;
    if (castling === "-") {
      response += `- Không còn quyền nhập thành\n`;
    } else {
      if (castling.includes("K")) response += `- Trắng: Nhập thành ngắn ✓\n`;
      if (castling.includes("Q")) response += `- Trắng: Nhập thành dài ✓\n`;
      if (castling.includes("k")) response += `- Đen: Nhập thành ngắn ✓\n`;
      if (castling.includes("q")) response += `- Đen: Nhập thành dài ✓\n`;
    }

    // Best move suggestion
    if (result.bestMove && !chess.isGameOver()) {
      const bestMoveSan = uciToSan(chess, result.bestMove);
      response += `\n**5. Gợi ý:**\n`;
      response += `- Nước đi tốt nhất: **${bestMoveSan}**\n`;

      if (result.pv.length > 2) {
        response += `- Biến chính: `;
        const pvChess = new Chess(fen);
        const pvMoves: string[] = [];
        for (const uciMove of result.pv.slice(0, 5)) {
          const san = uciToSan(pvChess, uciMove);
          pvMoves.push(san);
          try {
            const from = uciMove.substring(0, 2) as Square;
            const to = uciMove.substring(2, 4) as Square;
            const promotion = uciMove.length > 4 ? uciMove[4] : undefined;
            pvChess.move({ from, to, promotion });
          } catch {
            break;
          }
        }
        response += pvMoves.join(" → ");
      }
    }

    return {
      content: [{ type: "text", text: response }],
    };
  }

  async run(): Promise<void> {
    // Try to initialize Stockfish engine
    console.error("Đang khởi động Chess MCP Server...");
    this.engineReady = await this.engine.init();

    if (this.engineReady) {
      console.error("✓ Stockfish engine đã sẵn sàng");
    } else {
      console.error("⚠ Stockfish không khả dụng. Một số tính năng sẽ bị giới hạn.");
      console.error("  Để có đầy đủ tính năng, hãy cài đặt Stockfish:");
      console.error("  - macOS: brew install stockfish");
      console.error("  - Ubuntu: sudo apt install stockfish");
      console.error("  - Windows: Tải từ https://stockfishchess.org/download/");
    }

    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error("Chess MCP Server đang chạy...");
  }
}

// Run server
const server = new ChessMCPServer();
server.run().catch(console.error);
