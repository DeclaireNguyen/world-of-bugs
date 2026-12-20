# NET DROP — Game Design Document

Tài liệu chi tiết cơ chế, thông số, bọ và buff của bản game hiện tại.
Mọi con số dưới đây đến từ `src/config.js` và logic trong `game.js`.
Khi thay đổi cân bằng, cập nhật bảng ở đây cùng lúc.

- Thể loại: hyper-casual arcade / bắt bọ bằng lưới, một hành động duy nhất.
- Nền tảng: trình duyệt, canvas 2D, không asset ngoài (hình vẽ thủ tục, âm thanh WebAudio tổng hợp).
- Phiên chơi: 1–3 phút mỗi ván, chơi lại tức thì.
- Ngôn ngữ trên màn hình: gần như không chữ, chủ yếu dùng icon.

---

## 1. High concept

Người chơi kéo một hình chữ nhật trên đồng cỏ đầy bọ rồi thả lưới xuống.
Bướm di chuyển theo các quỹ đạo có thể đọc được, nên kỹ năng nằm ở việc **dự đoán vị trí tương lai**
của bọ và chọn **kích thước lưới** phù hợp:

> **Lưới càng to → bắt càng nhiều nhưng rơi càng chậm. Lưới càng nhỏ → rơi gần như tức thì nhưng phải cực chính xác.**

Không có 3 mạng. Áp lực là **thanh sinh mệnh (energy)**: luôn giảm, giảm nhanh dần theo thời gian,
hồi lại khi bắt được bọ. Trượt lưới trắng = mất thêm một ít.

Vòng lặp mơ ước: *quét sân → dự đoán → chọn cỡ lưới → thả → nhìn điểm nảy lên → lặp lại.*

---

## 2. Thế giới và khung hình

| Thông số | Giá trị | Ý nghĩa |
|---|---|---|
| `BASE_W × BASE_H` | 1000 × 640 | Thế giới logic, được letterbox vào cửa sổ |
| Tâm sân | (500, 320) | `FIELD_CX`, `FIELD_CY` |
| Nửa rộng / nửa cao gốc | 448 / 264 | `FIELD_HW`, `FIELD_HH` |
| `FIELD_GROWTH` | 0.0020 / giây | Sân nở ra theo thời gian sống |
| `FIELD_MAX_SCALE` | 2.0 | Trần nở |
| `FIELD_VIEW_MAX` | 0.8 | Trần cứng: sân không bao giờ chiếm quá 80% khung hình |
| `FIELD_START_SCALE` | 0.72 | Cỡ sân đầu ván — camera giữ sân đúng cỡ này trên màn hình |

- Sân bắt đầu ở tỉ lệ **0.72**, nở dần tới **2.0** (đạt trần sau khoảng 640 giây).
- **Cỡ sân trên màn hình được giữ cố định**: khi sân nở, camera zoom out tương ứng
  để sân luôn hiển thị đúng cỡ như lúc đầu, không to ra theo tỉ lệ màn hình.
  `FIELD_VIEW_MAX` chỉ là trần an toàn.
- Toạ độ chuột/touch được quy đổi ngược qua zoom (`toWorld`), nên kéo lưới luôn đúng vị trí.
- Render được scale theo `devicePixelRatio` (tối đa 2) và kích thước cửa sổ.

### Map
Chọn map ở màn hình title (lưu vào `netdrop_map`). Mỗi map đổi bảng màu và có thể override vài hằng độ khó:

| Map | Tông màu | Ghi chú |
|---|---|---|
| `meadow` | xanh cỏ sáng trên nền nâu rêu | map gốc, dùng giá trị gốc: `SPAWN_MIN` 0.50, `DRAIN_BASE` 2.5, `DRAIN_PER_CATCH` 0.025, `FIELD_GROWTH` 0.0020, `BUG_CAP_STEP` 1. `roster` đổi cast: beetle → **stick bug**. |
| `night` | xanh đêm tối (`#0d0b1a`), sân xanh thẫm, hoa tím | khó hơn: `SPAWN_MIN` 0.42, `DRAIN_BASE` 2.8, `DRAIN_PER_CATCH` 0.0375 (gấp rưỡi meadow), `FIELD_GROWTH` 0.0023, `BUG_CAP_STEP` 1.2. `roster`: fly → **cricket**, bee → **ghostmoth**, grasshopper → **spider**. `bugVariants` chỉ đổi màu moth/butterfly và base speed của beetle. |

Override map được ghi đè trực tiếp lên `CFG` lúc `applyMap`, khôi phục từ bảng `BASE` trong `game.js` khi đổi map.
Variant bọ không đụng vào `CFG.BUGS`: mỗi con bọ mang bản `stats`/`vc` (màu) riêng lúc spawn.

---

## 3. Cơ chế lưới

### 3.1 Thao tác
1. Nhấn (pointer down) bên trong sân → bắt đầu: góc A tại điểm nhấn.
2. Kéo tới điểm đối diện → góc B, hợp thành hình chữ nhật A–B.
3. Thả tay → lưới rơi sau một **độ trễ phụ thuộc kích thước**.
4. Lưới rơi xuống, chấm điểm, hồi điểm, rồi biến mất.

Không có cán lưới. Góc B bị giới hạn trong sân và trong bán kính `maxSize` so với A.

Bàn phím (hỗ trợ phụ): `Space`/`Enter` bắt đầu và giữ để phóng to lưới, mũi tên để tinh chỉnh,
thả phím để thả lưới.

### 3.2 Kích thước

| Thông số | Giá trị |
|---|---|
| Cạnh nhỏ nhất | `RECT_MIN` = 40 |
| Cạnh lớn nhất | `RECT_MAX` = 150 (＋`BUFF_WIDE_BONUS` = 70 khi có buff `wide`) |

- Thả khi `min(w, h) < 40` → lưới bị hủy, không rơi.
- Kích thước được chuẩn hoá bằng **nửa đường chéo**: `norm = (halfDiag − min) / (max − min)`, kẹp trong [0, 1].

### 3.3 Độ trễ rơi

```
delay = (DELAY_MIN + (DELAY_MAX − DELAY_MIN) × norm) × (rapid ? BUFF_RAPID_DELAY : 1)
```

| Thông số | Giá trị |
|---|---|
| `DELAY_MIN` | 0.40 s (lưới nhỏ nhất) |
| `DELAY_MAX` | 1.18 s (lưới lớn nhất) |
| `BUFF_RAPID_DELAY` | 0.45 (nhân độ trễ khi có buff `rapid`) |
| `COOLDOWN` | 0.12 s sau khi lưới chạm đất |

Đây là **điểm giao thoa cốt lõi**: lưới to che nhiều diện tích nhưng phải đoán xa hơn; lưới nhỏ gần như tức thời nhưng cần đọc chính xác.

### 3.4 Phán định trúng
Mỗi con bọ được tính là trong lưới nếu tâm bọ nằm trong hình chữ nhật cộng thêm padding
`b.r × CATCH_FUDGE` (0.5) về mọi phía.

- `NEAR_MISS_MARGIN` = 16: khoảng cách 16px quanh lưới được coi là "suýt trúng" → có hiệu ứng + âm tick, nhưng vẫn tính là trượt.

### 3.5 Hạng độ chính xác
Đã bỏ. Mỗi bọ bắt được ăn đủ điểm gốc, không còn hệ số theo vị trí trong lưới.
Hiệu ứng khi lưới rơi: bắt bọ thường → vòng vàng; chỉ bắt bọ buff → màu của buff; chỉ bắt coin → vàng đồng.

---

## 4. Điểm số

**Điểm = số bọ bắt được trong ván.** Mỗi con bắt được +1, bất kể loại. Highscore là số bọ nhiều nhất
bắt được trong một ván.

Multi-catch được tính, dùng cho âm thanh, hiệu ứng và cho **sinh mệnh hồi lại**
(`sum` là tổng điểm thô của lần thả).
Chỉ có con số hiển thị ở HUD và highscore là số bọ.

| Nhân | Công thức | Trần |
|---|---|---|
| Multi (nhiều bọ trong một lưới) | 1 con: ×1.0 · 2 con: ×1.3 · 3 con: ×1.4 · 4 con: ×1.5 · ... mỗi con thêm +0.1 | ×2.0 |

- Multi-catch hiện chữ `×N.N` riêng: cỡ lớn hơn chữ điểm một chút, màu xanh nhạt (`#9fe8ff`), có pop nhẹ — tách khỏi chữ điểm vàng của bọ mà không quá rực.

- Không còn combo theo chuỗi: mỗi lần thả chỉ phụ thuộc số bọ bắt được trong chính lưới đó.
- Huy chương theo số bọ bắt được: **15 / 30 / 50 / 80** (`MEDALS`).

---

## 5. Thanh sinh mệnh (Energy)

| Thông số | Giá trị |
|---|---|
| Bắt đầu | `ENERGY_START` = 80 (0.8 thanh), bị kẹp theo trần hiện tại |
| Trần lúc đầu | `ENERGY_MAX_START` = 50, mỗi giây +0.3 tới `ENERGY_MAX` = 400 (4 thanh) |
| Hao cơ bản | `DRAIN_BASE` = 2.5 / giây (map Night Bog 2.8) |
| Gia tốc hao | `DRAIN_RAMP` = 0.015 / giây cho mỗi giây sống |
| Hao theo số bắt | `DRAIN_PER_CATCH` = 0.025 — cứ 100 bọ bắt được thì +2.5/s (map Night Bog 0.0375, gấp rưỡi) |
| Hồi khi bắt bọ thường | **đúng bằng tổng điểm bọ × multi multiplier** (moth/butterfly 4, fly 6, bee 8, beetle 12, grasshopper/spider 20...) |
| Hồi khi bắt bọ tiền / bọ buff | 10% trần thanh hiện tại (`ENERGY_PICKUP_FRAC`) |
| Phạt khi thả trượt (không bắt được con nào) | `MISS_PENALTY_FRAC` = 0.10 → mất 10% trần thanh hiện tại |

Đơn vị sinh mệnh là **phần trăm thanh** (×100): 100 = đầy 1 thanh, trần tối đa 200 = 2 thanh.
Thanh HUD vẫn vẽ theo tỉ lệ `energy / energyMax`, nên trông như cũ.

Độ khó tăng dần đến từ **hai** thứ: trần thanh thấp lúc đầu (99) rồi tăng dần, và tốc độ hao tăng dần theo thời gian.
Lượng hồi khi bắt bọ là cố định, không giảm theo thời gian.

```
hao mỗi giây = 0.031 + 0.00026 × (số giây đã sống)
```

- Ở giây 0: 0.031/s → ở giây 120: 0.062/s → ở giây 300: 0.109/s.
- Khi thanh về 0 → kết thúc ván.
- Dưới 25%: thanh nhấp nháy + âm cảnh báo mỗi giây.
- **Buff `calm` giảm 80% tốc độ hao** (còn 20%) trong thời gian hiệu lực.

### Hiệu ứng "ghost trailing" (kiểu thanh máu LoL)
- Khi có thay đổi đột ngột (hồi hoặc bị phạt), đoạn chênh lệch được giữ nguyên ~0.18 s,
  rồi mới thu về giá trị hiện tại.
- Hao thụ động bình thường **không** kích hoạt ghost.
- Màu: đỏ nhạt khi mất, trắng mờ khi hồi. Đoạn ghost bo tròn cùng bán kính với thanh chính.

---

## 6. Bọ

Mỗi bọ thường có hai biến thể hiếm (roll độc lập theo thứ tự prismatic trước):
- **shiny** — 1/1000 (`SHINY_ODDS`): quầng vàng nhấp nháy, tinh thể xoay quanh.
- **prismatic** — 1/10000 (`PRISMATIC_ODDS`): hiếm hơn 10 lần, quầng cầu vồng và tinh thể xanh ngọc.

Bắt được bọ biến thể **đầy thanh sinh mệnh ngay lập tức**, hiện `SHINY!` / `PRISMATIC!`. Album đánh dấu ★ cho shiny và ◆ cho prismatic. Bọ tiền và bọ buff không bao giờ có biến thể.

| Loại | Tốc độ | Bán kính | Điểm | Archetype | Đặc trưng |
|---|---|---|---|---|---|
| moth | 36 | 16 | 4 | `drifter` | lang thang, hướng trôi chậm theo sine |
| butterfly | 48 | 15 | 4 | `floater` | quỹ đạo Lissajous quanh một điểm neo trôi |
| fly | 48 | 14 | 5 | `zigzag` | chạy thẳng theo chu kỳ, rồi rẽ; hai hướng chỉ chênh 20–45°, đổi hướng mỗi 1.3 s; telegraph 0.22 s trước khi rẽ |
| bee | 101 | 14 | 8 | `orbiter` | bay theo quỹ đạo hình số 8 (Lissajous 1:2) quanh điểm neo di chuyển; biên ngang 58–95 |
| beetle | 40 | 18 | 6 | `tank` (mai giáp) | nảy tường, tốc độ không đổi khi đóng mai; mai mở 4.5 s thì bắt được, đóng 2.5 s thì **lưới dội ra**; báo trước 1 s |
| grasshopper | hover 22 / dash 120 | 15 | 10 | `dasher` | lượn 0.32 s, ngắm 0.28 s (có vạch telegraph), lao 1.1 s rồi nảy; chân sau dài gấp khúc |
| coin | 105 | 15 | 0 | `evader` | nảy tường, sống 9 s, cho 3–6 tiền |
| buff_rapid | 140 | 14 | 0 | `evader` | buff giảm độ trễ lưới |
| buff_wide | 126 | 14 | 0 | `evader` | buff tăng max cỡ lưới |
| buff_swarm | 154 | 14 | 0 | `evader` | buff tăng spawn và cap |
| buff_calm | 133 | 14 | 0 | `evader` | buff giảm 80% tốc độ hao sinh mệnh |

### Thứ tự xuất hiện theo từng map
Mỗi map có cast riêng (roster đổi vài con). Thứ tự mở khoá theo `INTRO_CAP` (mục "Chọn loại bọ"),
và mỗi bọ thuộc một **tier** độ khó:

| Tier | Mở khi cap ≥ | Map Meadow (sáng) | Map Night Bog (tối) | Điểm |
|---|---|---|---|---|
| 1 | có sẵn | moth, butterfly | moth, butterfly (đổi màu tím/hồng) | 4 |
| 2 | 5 | fly | cricket | 5 |
| 3 | 8 | stick | beetle | 6 |
| 4 | 12 | bee | ghostmoth | 8 |
| 5 | 16 | grasshopper | spider | 10 |

| Tier | Loại | Tốc độ | Bán kính | Archetype | Đặc trưng |
|---|---|---|---|---|---|
   | 3 | stick | 26 | 24 | `drifter` | bay lượn chậm bình thường; màu gần như hòa vào sân (ngụy trang), không có bóng; thân dài nhiều đốt, 6 chân khớp |
| 2 | cricket | 46 (lúc nhảy ×2.4) | 14 | `hopper` | nhảy 0.28 s rồi đứng yên 0.55 s, lặp lại; hướng nhảy xen kẽ trái/phải quanh một trục xoay chậm |
| 4 | ghostmoth | 49 | 15 | `phaser` | hiện 1.5 s rồi **mờ gần như tàng hình** 4 s (còn ~5% độ hiện, fade mượt); vẫn bắt được |
| 5 | spider | 40 | 15 | `swinger` | tụt xuống trên tơ, chỉ đi lên/xuống theo phương thẳng đứng, rồi rút lên và thả chỗ khác |

### Cast theo map
Mỗi map có một cast riêng: roster đổi vài con trong pool cơ bản.

**Map Meadow (sáng)** — map gốc, dễ hơn.
- Pool: moth, butterfly (có sẵn) → fly (tier 2) → **stick** (tier 3, thay beetle) → bee (tier 4) → grasshopper (tier 5).
- Không có override độ khó: dùng toàn bộ giá trị gốc của `CFG` (`SPAWN_MIN` 0.50, `DRAIN_BASE` 2.5, `DRAIN_PER_CATCH` 0.025, `FIELD_GROWTH` 0.0020, `BUG_CAP_STEP` 1).
- Bảng màu: sân xanh cỏ (`#a9c964`), viền `#8fb24b`, hoa vàng (`#f2c14a` / `#e09a2d`), nền nâu rêu `#26261f`.
- Đặc trưng: stick bug ngụy trang gần như hòa vào sân; grasshopper lao theo nhịp.

**Map Night Bog (tối)** — khó hơn.
- Pool: moth, butterfly (đổi màu tím/hồng) → cricket (tier 2, thay fly) → beetle (tier 3) → ghostmoth (tier 4, thay bee) → spider (tier 5, thay grasshopper).
- Override độ khó: `SPAWN_MIN` 0.42, `DRAIN_BASE` 2.8, `DRAIN_PER_CATCH` 0.0375, `FIELD_GROWTH` 0.0023, `BUG_CAP_STEP` 1.2.
- Bảng màu: sân xanh thẫm (`#3b4a5e`), viền `#26364a`, hoa tím (`#7a6bd8` / `#4a3fa0`), nền gần đen `#0d0b1a`.
- `bugVariants`: đổi màu moth/butterfly và tốc độ beetle (52).
- Đặc trưng: ghostmoth mờ gần như tàng hình, spider treo tơ lên xuống.

### Triết lý cân bằng
Mọi bọ đều "bắt là xong", nên độ khó đến từ **khả năng đoán trước** và **cách chúng di chuyển**:

- **Độ khó nằm ở di chuyển**: fly rẽ theo chu kỳ nhưng hai hướng chỉ chênh 20–45° (dễ đoán hơn trước), grasshopper lao theo nhịp,
  evader nhanh và nảy tường. moth/butterfly/bee chậm và dễ đọc hơn → điểm thấp.
- **Điểm tỉ lệ với độ khó** chứ không theo kích thước, chia theo tier: moth/butterfly 4, fly/cricket 5, beetle/stick 6, bee/ghostmoth 8, grasshopper/spider 10.
- **Mọi bọ trong pool spawn đều nhau** (không còn trọng số theo điểm).
- **Beetle là bọ giáp theo nhịp**: mai mở **4.5 s** (bắt được), đóng **2.5 s** (lưới dội ra, có âm "clang"
  và dấu ×, không mất thêm sinh mệnh), báo trước **1 s** bằng nhấp nháy. Tốc độ không đổi khi đóng mai. Nhìn là phân biệt được: mai đóng = khối dome tối liền, đường nối dày;
  mai mở = cánh tách hai bên, lộ thân sáng vàng phát sáng. Đây là con bọ dạy người chơi canh nhịp,
  không chỉ kéo to.
- **fly xuất hiện từ wave 2** để wave đầu chỉ có bọ hiền, tránh mở màn quá gắt.

Tốc độ thực tế = `speed × speedMult`.

### Archetype
- **drifter** (`moth`): hướng xoay theo sine, bị kéo về phía sân khi ra biên.
- **floater** (`butterfly`): hai dao động sine khác tần số quanh điểm neo; điểm neo trôi nhẹ.
- **orbiter** (`bee`): quỹ đạo hình số 8 (Lissajous 1:2) quanh điểm neo trôi chậm, nhịp bay chuẩn theo tốc độ.
- **zigzag** (`fly`): đường tam giác lặp lại — chạy thẳng `turnEvery` giây, rồi rẽ góc ngẫu nhiên 60–120°.
  Trước khi rẽ có pha telegraph (giảm tốc, vẫy cánh), nên đường đi đọc được.
- **tank** (`beetle`): bay thẳng, phản xạ ở tường.
- **dasher** (`grasshopper`): chu kỳ hover → ngắm → lao. Vạch ngắm hiện trước khi lao.
- **drifter** (`stick`): bay lượn chậm, hướng hơi lắc nhẹ. Thân là vài que cùng màu với sân nên gần như khó thấy.
- **hopper** (`cricket`): nhảy theo hình zig-zag — mỗi cú nhảy lệch ±40° xen kẽ quanh một trục xoay chậm, rồi đứng yên một nhịp. Khe bắt là lúc nó đứng yên.
- **phaser** (`ghostmoth`): hiện 1.5 s rồi fade xuống gần như tàng hình (~5%) trong 4 s theo chu kỳ cố định, fade mượt chứ không cắt đột ngột; cánh và râu cũng mờ theo. Lúc tàng hình vẫn bắt được (gần như không thấy nhưng vẫn trúng nếu đoán đúng vị trí). Quỹ đạo trôi mượt, dễ đoán.
- **swinger** (`spider`): treo trên tơ từ đỉnh sân, chỉ di chuyển lên xuống theo dây; độ sâu mỗi lần thả là ngẫu nhiên (45–95% chiều cao sân), giữ ở dưới 1.35 s rồi rút lên và thả xuống chỗ khác.
- **evader** (`coin` và các bọ buff): bay thẳng nhanh, nảy tường tất định.
  **Cố ý không né lưới** — nếu né thì người chơi có cảm giác bị chơi bẩn; khó là do tốc độ, không do gian lận.

### Chọn loại bọ
Bọ mới mở khoá theo **cap bọ lớn nhất đã đạt trong ván** (`capSeen`), không theo số wave:

| Loại | Mở khi cap ≥ |
|---|---|
| moth, butterfly | (có sẵn) |
| fly | 5 (`INTRO_CAP.fly`) |
| bee | 12 |
| beetle | 8 |
| grasshopper | 16 |

Map sáng dùng roster thay thế: beetle → stick. Map tối thay: fly → cricket, bee → ghostmoth, grasshopper → spider (cùng ngưỡng cap).

Nhờ vậy người chơi giỏi (bắt nhiều, cap cao) gặp bọ mới nhanh hơn người chơi chậm,
và việc "giới thiệu bọ mới" phụ thuộc đúng vào áp lực thực tế của ván.
Cap chỉ tăng **từng bước một** theo số bọ đã bắt, nên mỗi loại bọ xuất hiện lần lượt, không ập một lúc.

### Spawn
- Mỗi lần spawn ra **đúng một con bọ** tại một vị trí ngẫu nhiên trong sân (không còn spawn theo cụm).
- Chỉ bọ thường mới bị tính vào cap. **Bọ tiền và bọ buff không tính** vào max bọ, nên chúng luôn xuất hiện thêm. Con số dưới thanh sinh mệnh cũng đếm theo cách này.
- Vì mỗi lần chỉ một con, tốc độ spawn là đòn bẩy chính để lấp sân, và nó bị chặn bởi **hai giới hạn AND**: theo cap và theo thời gian (xem mục 7).

---

## 7. Nhịp độ khó

| Thông số | Giá trị | Ý nghĩa |
|---|---|---|
| `WAVE_SECONDS` | 20 s | Mỗi wave dài 20 giây (có âm chuông) |
| `SPAWN_BASE` | 2.4 s | Khoảng cách spawn khi cap = 2 (giới hạn theo cap) |
| `SPAWN_CAP_EXP` | 0.55 | Số mũ: spawn tỉ lệ thuận với cap nhưng dưới tuyến tính |
| `SPAWN_MIN` | 0.50 s | Sàn của cả hai giới hạn |
| `SPAWN_MIN_START` | 2.0 s | Giới hạn thời gian lúc bắt đầu |
| `SPAWN_MIN_RAMP` | 0.010 | Giới hạn thời gian giảm dần mỗi giây sống |
| `BUG_CAP_BASE` | 2 | Cap khởi điểm |
| `BUG_CAP_STEP` | 1 | Mỗi bậc cap đắt dần: +1 con (tổng 1) → +2 (tổng 3) → +3 (tổng 6)… cap 2 → 3 → 4 → 5; map tối 1.2 |
| `BUG_CAP_MAX` | 24 | Trần |
| `SPEED_RAMP` | 0.035 | Tốc độ bọ tăng mỗi wave |
| `SPEED_MAX` | 1.9 | Trần hệ số tốc độ |
| `SCORE_SPEED` | 0.0004 | Tốc độ còn tăng nhẹ theo điểm |

```
target        = 2 + 0.5 × (wave − 1)                // chỉ dùng cho hiển thị
spawnInterval = max( timeLimit, capLimit )
timeLimit     = max(0.50, 2.0 − 0.010 × giây_đã_sống)
capLimit      = 2.4 × (2 / cap) ^ 0.55
cap           = 2 + số_bậc_lớn_nhất_sao_cho step × n(n+1)/2 ≤ tổng_bọ_đã_bắt   // mỗi bậc +1 con
speedMult     = min(1.9, 1 + 0.035 × (wave−1) + 0.0004 × score)
```

Cap giờ **chỉ phụ thuộc số bọ đã bắt trong cả ván**, tăng đều từng con một (không còn nhảy 2–3 số mỗi wave),
nên tốc độ nới cap ổn định. Wave chỉ còn là đồng hồ: nó điều khiển tốc độ bọ, âm chuông và
`CATCH_CARRY` (50%) số bọ đã bắt giữ lại khi sang wave mới.

**Hai giới hạn spawn là AND, không phải OR** — khoảng cách spawn lấy cái **chậm hơn** của hai cái:
- *Giới hạn theo cap*: cap càng lớn thì bọ càng được lấp nhanh, nhưng dưới tuyến tính (số mũ 0.55).
- *Giới hạn theo thời gian*: bắt đầu ở 2.0 s, giảm 0.010 mỗi giây, chạm đáy 0.50 s sau ~150 s.

Vì cap tăng rất nhanh, giới hạn thời gian chính là thứ giữ đầu game thưa thớt: ở 0 s, dù cap đã cao thì spawn vẫn cách 2.0 s.
Ví dụ: t=0 s → 2.0 s; t=60 s → 1.40 s; t=150 s trở đi: cap 8 → 1.12 s, cap 12 → 0.90 s, cap 16 → 0.77 s, cap 24 → 0.62 s.

Bọ spawn thành cụm ở một vị trí ngẫu nhiên trong sân, không quá cap.

---

## 8. Bọ đặc biệt

> **Tạm thời tắt toàn bộ buff** (`BUFFS_ENABLED: false` trong `src/config.js`): bọ buff không spawn, shop buff ẩn khỏi menu, hiệu ứng buff không kích hoạt. Bật lại bằng cách đổi cờ này thành `true`. Phần dưới mô tả trạng thái khi bật.

Bọ đặc biệt dùng **hai bộ đếm riêng, độc lập**, nên việc spawn bọ này không làm trễ bọ kia:

- **Bọ tiền** (`coinT`): con đầu sau **6 s**, con thứ hai sau **8 s** nữa, sau đó ngẫu nhiên **10–15 s**.
- **Bọ buff** (`buffT`): ngẫu nhiên **12–15 s** (`BUFF_SPAWN_MIN`–`MAX`).
  Chỉ spawn khi đã mở khoá ít nhất một buff và **cap bọ lớn nhất đạt > 5** (`BUFF_EARLY_CAP`),
  tức early–mid game. Nếu chưa thoả điều kiện, hết giờ thì bỏ qua lượt đó (không tạo bọ tiền thay thế).

> Lưu ý: bọ buff chỉ xuất hiện với những buff bạn đã mua ít nhất 1 level trong shop.

### Bọ tiền
- Tốc độ 105, nảy tường, **sống 9 s** (`COIN_LIFE`) rồi biến mất.
- Bắt được: +3–6 tiền (`COIN_MIN`–`COIN_MAX`) và +10% trần thanh sinh mệnh.

### Bọ buff
- Tốc độ 126–154 (nhanh nhất trong game), **sống 9 s** (`BUFF_LIFE`), có vòng đời hiển thị quanh thân.
- Màu thân theo buff mà nó cho.
- Bắt được: kích hoạt buff tương ứng +10% trần thanh sinh mệnh.

---

## 9. Buff

| Buff | Màu | Tác dụng | Tô màu cho |
|---|---|---|---|
| `rapid` | `#8fd8ff` xanh nhạt | Nhân độ trễ rơi lưới ×0.45 | Viền load của lưới |
| `wide` | `#ffa8d8` hồng | Cộng 70 vào cỡ lưới tối đa | Viền load của lưới |
| `swarm` | `#c9a8ff` tím | Spawn nhanh hơn ×0.55 khoảng cách, cap ×1.5 | Bọ sinh ra trong thời gian buff |
| `calm` | `#9fe8c0` xanh lá | Giảm 80% tốc độ hao sinh mệnh (chỉ còn hao 20%) | Thanh sinh mệnh |

### Thời lượng
```
thời lượng = 7 + 1 × (level − 1)   // giây
```
| Level | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Thời lượng | 7.0 | 8.0 | 9.0 | 10.0 | 11.0 |

- Nhiều lần bắt cùng một buff không cộng dồn thời gian; chỉ giữ mức lớn hơn (`max`).
- Màu chỉ áp dụng cho đúng thứ buff thay đổi:
  - `rapid`/`wide` → lưới (viền lưới luôn trắng, **phần load** mới mang màu buff).
  - `calm` → thanh sinh mệnh.
  - `swarm` → các bọ sinh ra trong thời gian buff.

---

## 10. Tiền tệ và shop (meta)

### Kiếm tiền trong ván
| Nguồn | Giá trị |
|---|---|
| Bọ tiền | 3–6 mỗi con |
| Bắt ≥3 bọ một lưới | +2 |
| Bắt ≥5 bọ một lưới | +5 |
| Sống sót (cuối ván) | 0.8 × số giây sống, làm tròn xuống |

Tiền chỉ được cộng vào ví khi ván kết thúc (cả tiền trong ván lẫn tiền sống sót).

### Shop
- Mở từ màn Title (góc) và từ màn Game Over.
- Mỗi buff có 5 level; giá để lên level tiếp theo:

| Từ level | 0 → 1 | 1 → 2 | 2 → 3 | 3 → 4 | 4 → 5 |
|---|---|---|---|---|---|
| Giá | 15 | 30 | 55 | 90 | 140 |

- Buff chưa mua (level 0) sẽ không xuất hiện dưới dạng bọ buff trong ván.
- Không có shop nào khác; mọi nâng cấp đều nằm ở đây.

### Lưu trữ (localStorage)
| Key | Nội dung |
|---|---|
| `netdrop_money` | số tiền trong ví |
| `netdrop_buffs` | JSON level từng buff |
| `netdrop_best_caught` | highscore: số bọ nhiều nhất bắt được trong một ván |
| `netdrop_mute` | `1` nếu tắt âm |
| `netdrop_played` | đã chơi lần nào chưa (để tắt gợi ý) |
| `netdrop_map` | map đang chọn (`meadow` / `night`) |
| `netdrop_album` | JSON album: theo map, mỗi loại bọ đã bắt (số lần, từng bắt shiny / prismatic chưa) |

---

## 11. Trình bày & cảm giác

- **Phong cách**: vector phẳng kiểu giấy cắt, bảng màu đất ấm (`#26261f` nền, sân `#a9c964`).
- **Không chữ**: màn hình dùng icon (đồng tiền, ngôi sao, huy chương, loa).
- **Feedback**:
  - Hạt bụi bắn ra khi bắt bọ, màu vàng.
  - Chữ số nảy lên tại điểm bắt (`+N`).
  - Lưới có bóng đổ đậm dần khi rơi; vòng đếm ngược chạy quanh viền.
  - Rung màn hình nhẹ khi trượt.
  - Điểm hiển thị cuộn dần lên (không nhảy số).
  - **Số điểm nằm trong sân**: vẽ ngay trên nền map, dưới lớp bọ và lưới, alpha mờ (~0.22) để blend vào địa hình thay vì chiếm chỗ trên HUD.
  - **HUD tối giản**: thanh sinh mệnh sát mép trên, mỏng và dài; số bọ hiện tại / trần nằm ngay bên phải thanh; không hiện ví tiền khi đang chơi.
  - **Sân chiếm gần hết màn hình**: `FIELD_VIEW_MAX` 0.92, camera zoom-out giữ sân gần như lấp đầy khung.
  - Freeze-frame 0.05 s khi bắt ≥3 con.
  - **Nút quit** ở góc trên trái HUD: bấm là kết thúc ván ngay (đi qua luồng over bình thường, vẫn cộng tiền và lưu highscore).
- **Âm thanh tổng hợp (WebAudio)**:
  - whoosh khi thả lưới, snap khi chạm đất, hợp âm pentatonic theo số bọ.
  - tiếng xu khi bắt bọ tiền, hợp âm đi lên khi ăn buff.
  - tick khi suýt trúng, warn khi sinh mệnh thấp, thud khi trượt, bell khi lên wave, fanfare huy chương.
- **Huy chương** ở màn kết thúc: 800 / 1600 / 3000 / 5000.

---

## 12. Trạng thái màn hình

| Mode | Mô tả |
|---|---|
| `title` | Menu chính: nút chơi, chọn map, nút album, nút shop, nút âm thanh; vài con bướm trang trí bay |
| `play` | Ván chơi |
| `over` | **Cùng một menu** với `title` (`drawMenu`), chỉ khác: icon replay thay tam giác play, và hiện điểm ván vừa chơi + tiền nhận được + huy chương; highscore sáng lên khi lập kỷ lục |
| `shop` | Danh sách buff, giá, level pip; quay về màn hình đã mở nó |
| `album` | Lưới mọi loại bọ theo từng map: đã bắt thì vẽ đúng hình (kèm số lần, ★ shiny / ◆ prismatic), chưa bắt thì là bóng đen `?`; tab ở trên đổi map |

`G.shopFrom` ghi nhớ shop được mở từ `title` hay `over` để nút quay lại đúng chỗ.
