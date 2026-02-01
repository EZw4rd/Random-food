# Chess Move Suggester MCP Server

MCP Server giúp phân tích và gợi ý nước đi cờ vua tốt nhất sử dụng Stockfish engine.

## Tính năng

- **analyze_position**: Phân tích vị trí bàn cờ từ FEN notation
- **get_best_move**: Lấy nước đi tốt nhất cho vị trí hiện tại
- **get_top_moves**: Lấy top N nước đi tốt nhất
- **get_legal_moves**: Lấy tất cả nước đi hợp lệ
- **evaluate_move**: Đánh giá một nước đi cụ thể
- **explain_position**: Giải thích chi tiết vị trí bàn cờ

## Yêu cầu

### 1. Cài đặt Stockfish (Khuyến nghị)

Để có đầy đủ tính năng phân tích, bạn cần cài đặt Stockfish:

**macOS:**
```bash
brew install stockfish
```

**Ubuntu/Debian:**
```bash
sudo apt install stockfish
```

**Windows:**
- Tải từ [stockfishchess.org](https://stockfishchess.org/download/)
- Thêm vào PATH hoặc đặt trong thư mục project

### 2. Node.js

Yêu cầu Node.js 18+

## Cài đặt

```bash
cd chess-mcp-server
npm install
npm run build
```

## Cấu hình với Claude Desktop

Thêm vào file cấu hình Claude Desktop (`claude_desktop_config.json`):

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

Hoặc sử dụng công cụ như:
- Chess.com Analysis Board có hiện FEN
- Lichess.org có copy FEN
- Browser extension để lấy FEN tự động

### Ví dụ sử dụng

**Phân tích vị trí:**
```
Phân tích vị trí này: rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1
```

**Lấy nước đi tốt nhất:**
```
Nước đi tốt nhất cho vị trí: r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4
```

**Đánh giá nước đi:**
```
Đánh giá nước Nf3 trong vị trí: rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1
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
- Hai số cuối = đồng hồ

## Troubleshooting

### Stockfish không hoạt động

1. Kiểm tra Stockfish đã cài đặt:
   ```bash
   which stockfish  # macOS/Linux
   where stockfish  # Windows
   ```

2. Thử chạy Stockfish trực tiếp:
   ```bash
   stockfish
   # Gõ "uci" và Enter, phải thấy "uciok"
   ```

3. Nếu Stockfish ở thư mục khác, tạo symlink hoặc thêm vào PATH

### Lỗi "FEN không hợp lệ"

- Kiểm tra FEN copy đầy đủ
- FEN phải có 6 phần, cách nhau bởi dấu cách
- Ví dụ FEN hợp lệ: `rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1`

## License

MIT
