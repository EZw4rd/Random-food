# Chess Move Suggester MCP Server

MCP Server giúp phân tích và gợi ý nước đi cờ vua tốt nhất. **Không cần cài đặt Stockfish** - engine chạy hoàn toàn trong JavaScript!

## Tính năng

| Tool | Mô tả |
|------|-------|
| `analyze_position` | Phân tích vị trí bàn cờ từ FEN notation |
| `get_best_move` | Lấy nước đi tốt nhất cho vị trí hiện tại |
| `get_top_moves` | Lấy top N nước đi tốt nhất |
| `get_legal_moves` | Lấy tất cả nước đi hợp lệ |
| `evaluate_move` | Đánh giá một nước đi cụ thể |
| `explain_position` | Giải thích chi tiết vị trí bàn cờ |

## Yêu cầu

- Node.js 18+
- Không cần cài đặt thêm gì! Stockfish.js chạy hoàn toàn trong JavaScript.

## Cài đặt

```bash
cd chess-mcp-server
npm install
npm run build
```

## Cấu hình với Claude Desktop

Thêm vào file cấu hình Claude Desktop:

**macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
**Windows:** `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "chess": {
      "command": "node",
      "args": ["/đường/dẫn/đến/chess-mcp-server/dist/index.js"]
    }
  }
}
```

## Cấu hình với Claude Code CLI

Thêm vào file `~/.claude/settings.json`:

```json
{
  "mcpServers": {
    "chess": {
      "command": "node",
      "args": ["/đường/dẫn/đến/chess-mcp-server/dist/index.js"]
    }
  }
}
```

## Cách sử dụng

### Lấy FEN từ Chess.com

1. Mở ván cờ trên Chess.com
2. Click vào biểu tượng **Share** hoặc **Settings**
3. Chọn **Copy FEN** hoặc tìm option FEN
4. Paste FEN vào khi hỏi Claude

Hoặc:
- Trên Analysis Board của Chess.com có hiển thị FEN
- Lichess.org có option copy FEN
- Có thể dùng browser extension để lấy FEN tự động

### Ví dụ sử dụng

**Phân tích vị trí:**
```
Phân tích vị trí này: rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1
```

**Lấy nước đi tốt nhất:**
```
Nước đi tốt nhất cho: r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4
```

**Đánh giá nước đi:**
```
Đánh giá nước Nf3 trong: rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1
```

**Xem top 5 nước đi:**
```
Top 5 nước đi cho vị trí: rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1
```

### FEN Notation

FEN (Forsyth-Edwards Notation) mô tả vị trí bàn cờ:

```
rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1
```

- Hàng ngang từ 8 đến 1 (trên xuống dưới)
- Chữ thường = quân đen, chữ HOA = quân trắng
- k/K = Vua, q/Q = Hậu, r/R = Xe, b/B = Tượng, n/N = Mã, p/P = Tốt
- Số = ô trống
- `w`/`b` = lượt trắng/đen
- `KQkq` = quyền nhập thành
- `-` hoặc ô = en passant
- Hai số cuối = half-move clock và full-move number

## Ví dụ FEN phổ biến

| Vị trí | FEN |
|--------|-----|
| Bắt đầu | `rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1` |
| Sau 1.e4 | `rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1` |
| Italian Game | `r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4` |

## Troubleshooting

### Lỗi "FEN không hợp lệ"

- Kiểm tra FEN copy đầy đủ
- FEN phải có 6 phần, cách nhau bởi dấu cách
- Ví dụ FEN hợp lệ: `rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1`

### Engine chậm

- Stockfish.js chạy trong JavaScript nên sẽ chậm hơn binary
- Độ sâu mặc định là 12, có thể giảm xuống 8-10 để nhanh hơn

## License

MIT
