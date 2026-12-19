# NET DROP — Cấu trúc dự án

Bản đồ thư mục và file, để mỗi lần sửa chỉ cần tra một chỗ.
Tất cả đường dẫn tính từ gốc dự án.

---

## 1. Cây thư mục

```
World of Bugs/
├── index.html          trang vào: canvas + nạp 2 script
├── game.js             toàn bộ engine, logic và vẽ (~1650 dòng)
├── src/
│   └── config.js       mọi hằng số cân bằng (window.CFG)
└── design/
    ├── GDD.md          thiết kế game: cơ chế, thông số, bọ, buff
    ├── STRUCTURE.md    file này
    └── PLAN.md         kế hoạch triển khai ban đầu (lịch sử, có thể lỗi thời)
```

Không có build step, không dependency, không asset. Mở `index.html` là chạy.

---

## 2. File nào sửa khi...

| Muốn thay đổi | Sửa ở |
|---|---|
| Tốc độ/kích thước/điểm của bọ, cap, spawn | `src/config.js` → `BUGS`, các hằng `SPAWN_*`, `BUG_CAP_*` |
| Độ trễ rơi lưới, cỡ lưới tối thiểu/tối đa | `src/config.js` → `DELAY_*`, `RECT_*` |
| Nhân combo/multi | `src/config.js` → `COMBO_*`, `MULTI_*` |
| Thanh sinh mệnh | `src/config.js` → `ENERGY_*`, `DRAIN_*`, `ENERGY_PICKUP_FRAC`, `MISS_PENALTY` |
| Nở sân, zoom camera | `src/config.js` → `FIELD_GROWTH`, `FIELD_MAX_SCALE`, `FIELD_VIEW_MAX` |
| Buff (thời lượng, giá, hiệu ứng) | `src/config.js` → các hằng `BUFF_*`, mảng `BUFFS` trong `game.js` |
| Tiền, shop, huy chương | `src/config.js` → `COIN_*`, `COMBO_MONEY`, `SURVIVAL_MONEY_PER_SEC`, `MEDALS` |
| Màu sắc | `src/config.js` → `COLORS` và `MAPS` (mỗi map có bảng màu riêng) |
| Thêm/sửa map, độ khó theo map | `src/config.js` → `MAPS`; áp dụng ở `applyMap` trong `game.js` |
| Album bọ | `game.js` → `album` (lưu trữ), `drawAlbum` (màn hình) |
| Hành vi di chuyển của bọ | `game.js` → `updateBug`, hàm theo từng archetype |
| Chọn loại/cụm bọ | `game.js` → `pickType`, `clusterCount`, `spawnCluster` |
| Phán định trúng, tính điểm | `game.js` → `judge` |
| Hiệu ứng thanh sinh mệnh | `game.js` → `startEnergyGhost`, `addEnergy`, `updateEnergyLag`, `drawHUD` |
| Vẽ lưới | `game.js` → `drawNet` |
| Vẽ bọ | `game.js` → `drawBug`, `drawWings` |
| HUD, title, shop, album, game over | `game.js` → `drawHUD`, `drawMenu` (dùng chung cho title + over), `drawShop`, `drawAlbum` |
| Âm thanh | `game.js` → đối tượng `Sound` |
| Input chuột/bàn phím | `game.js` → `handleTap`, `toWorld`, các listener pointer/keydown |

---

## 3. `game.js` theo thứ tự (dải dòng)

| Dải dòng | Mục | Nội dung chính |
|---|---|---|
| 1–10 | header | khai báo `CFG`, `C`, `TAU` |
| 11–28 | **view** | `cvs`, `ctx`, `view`, `resize()` |
| 29–58 | **helpers** | `rand`, `clamp`, `angDiff`, `toWorld`, `store` (localStorage), `F`, `fitField`, `inField` |
| 60–88 | **buffs** | `BUFFS` (id/màu), `wallet` (tiền, level, mua) |
| 89–135 | **sound** | đối tượng `Sound` tổng hợp WebAudio |
| 136–167 | **state** | đối tượng `G` (mọi trạng thái của ván) |
| 168–371 | **bugs** | `pickType`, `clusterCount`, `spawnCluster`, `spawnBug`, `keepInside`, `clampAnchor`, `updateBug` |
| 372–549 | **net** | `maxSize`, `delayMult`, tint, `sizeNorm`, `delayFor`, `beginNet`/`sizeNet`/`releaseNet`, `applyBuff`, `judge`, `updateNet` |
| 550–560 | **fx** | `burst`, `popText` |
| 561–590 | **spawn director** | `updateSpawn` (spawn thường + bọ đặc biệt + wave) |
| 591–644 | **energy** | ghost trailing và hao/hồi sinh mệnh |
| 645–692 | **flow** | `startGame`, `endGame`, `openShop` |
| 693–758 | **update** | cập nhật theo từng mode |
| 759–815 | **draw: field** | `roundRect`, `drawFlower`, `drawField` |
| 816–993 | **draw: bugs** | `drawWings`, `drawBug` |
| 994–1079 | **draw: net/fx** | `drawNet`, `drawFx` |
| 1080–1483 | **draw: HUD & screens** | `drawHUD`, `drawTitle`, `drawShop`, `drawOver`, huy chương |
| 1484–1543 | **draw** | `draw()`: camera, sân, bọ, lưới, fx, HUD, màn hình |
| 1544–1636 | **input** | pointer và bàn phím |
| 1637–1651 | **loop** | `frame()` với `requestAnimationFrame` |

> Dải dòng chỉ đúng ở thời điểm viết tài liệu; nếu sửa nhiều, tìm theo tên mục `/* ==== */`.

---

## 4. Kiến trúc tóm tắt

- **Không dùng module, IIFE một file.** `game.js` bọc toàn bộ trong một arrow IIFE.
- **`src/config.js` là nơi duy nhất chứa hằng số cân bằng** (`window.CFG`).
  Quy ước: không hard-code số gameplay trong `game.js`; nếu cần số mới, thêm vào `CFG`.
- **State tập trung trong `G`**: mode, điểm, đàn bọ, lưới, buff, sinh mệnh, tiền trong ván...
  Reset bằng `startGame()`.
- **Toạ độ**: thế giới logic 1000×640. `view.S` là tỉ lệ letterbox; `G.camZoom` là zoom camera.
  `toWorld()` quy đổi input ngược lại qua cả hai.
- **Sân** `F` được `fitField(scale)` cập nhật mỗi frame; mọi hệ thống đọc `F.l/t/r/b`.
- **Vòng lặp**: `update(dt)` rồi `draw()`. Có `G.freeze` (freeze-frame ngắn khi Perfect).
- **Mode**: `title | play | over | shop`; `update` và `draw` rẽ nhánh theo `G.mode`.

---

## 5. Quy ước khi sửa

1. **Đổi cân bằng → chỉ sửa `src/config.js`**, không đụng logic.
2. **Đổi hành vi → sửa `game.js`**, nhưng nếu phát sinh con số mới thì đưa vào `CFG`.
3. **Luôn cập nhật `design/GDD.md`** khi đổi thông số hoặc cơ chế, vì đây là tài liệu tham chiếu chính.
4. Không thêm dependency ngoài; giữ mục tiêu "mở `index.html` là chạy".
5. Không thêm asset file; hình vẽ bằng canvas, âm thanh bằng WebAudio.
6. Kiểm tra cú pháp nhanh trước khi chơi thử:
   ```
   node --check game.js
   node --check src/config.js
   ```

---

## 6. Ghi chú kỹ thuật

- **`design/PLAN.md`** là kế hoạch ban đầu, một số chỗ (3-strike, vòng tròn lưới...) đã lỗi thời.
  Nguồn sự thật hiện tại là `GDD.md`.
- **Persistence** qua `localStorage`: `netdrop_money`, `netdrop_buffs`, `netdrop_best_caught`,
  `netdrop_mute`, `netdrop_played`, `netdrop_map`, `netdrop_album` (xem GDD mục 10).
- **Không có test tự động.** Kiểm thử là mở trình duyệt và chơi thử.
- Game chỉ dùng input pointer (chuột/touch) và bàn phím phụ.
