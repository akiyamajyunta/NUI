from PIL import Image

THRESH_SUBJ = 0.9
NEAR_ONE = 254
WINDOW = 160
POINT = (0.5, 0.45)


def load_gray(path: str) -> tuple[list[int], int, int]:
    im = Image.open(path).convert("RGB")
    w, h = im.size
    data = list(im.getdata())
    gray = [p[0] for p in data]
    return gray, w, h


def point_window(w: int, h: int, px: float, py: float, size: int):
    half = size // 2
    cx = int(px * (w - 1))
    cy = int(py * (h - 1))
    x0 = max(0, cx - half)
    y0 = max(0, cy - half)
    x1 = min(w, x0 + size)
    y1 = min(h, y0 + size)
    return x0, y0, x1, y1


def count_r_lt_half(gray, w, h, win):
    x0, y0, x1, y1 = win
    n = 0
    for y in range(y0, y1):
        for x in range(x0, x1):
            if gray[y * w + x] < 128:
                n += 1
    return n, (x1 - x0) * (y1 - y0)


def local_bounds(w, h, point):
    cx = int(round(point[0] * (w - 1)))
    cy = int(round(point[1] * (h - 1)))
    half = max(48, int(round(min(w, h) * 0.55)))
    return (
        max(0, cx - half),
        min(w - 1, cx + half),
        max(0, cy - half),
        min(h - 1, cy + half),
    )


def find_seed(gray, w, h, point):
    x0, x1, y0, y1 = local_bounds(w, h, point)
    sx = int(round(point[0] * (w - 1)))
    sy = int(round(point[1] * (h - 1)))
    if gray[sy * w + sx] >= int(THRESH_SUBJ * 255):
        return sx, sy

    seen = [0] * (w * h)
    q = [sy * w + sx]
    seen[q[0]] = 1
    head = 0
    while head < len(q):
        idx = q[head]
        head += 1
        x = idx % w
        y = idx // w
        if gray[idx] >= int(THRESH_SUBJ * 255):
            return x, y
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if nx < x0 or nx > x1 or ny < y0 or ny > y1:
                continue
            ni = ny * w + nx
            if seen[ni]:
                continue
            seen[ni] = 1
            q.append(ni)
    return None


def component_bits(gray, w, h, point):
    seed = find_seed(gray, w, h, point)
    if seed is None:
        return None
    sx, sy = seed
    x0, x1, y0, y1 = local_bounds(w, h, point)
    if not (x0 <= sx <= x1 and y0 <= sy <= y1):
        return None
    comp = [0] * (w * h)
    seen = [0] * (w * h)
    q = [sy * w + sx]
    seen[q[0]] = 1
    comp[q[0]] = 1
    head = 0
    while head < len(q):
        idx = q[head]
        head += 1
        x = idx % w
        y = idx // w
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if nx < x0 or nx > x1 or ny < y0 or ny > y1:
                continue
            if gray[ny * w + nx] < int(THRESH_SUBJ * 255):
                continue
            ni = ny * w + nx
            if seen[ni]:
                continue
            seen[ni] = 1
            comp[ni] = 1
            q.append(ni)
    return comp


def fill_holes(comp, w, h):
    outside = [0] * (w * h)
    q = []

    def enq(x, y):
        i = y * w + x
        if comp[i] or outside[i]:
            return
        outside[i] = 1
        q.append(i)

    for x in range(w):
        enq(x, 0)
        enq(x, h - 1)
    for y in range(h):
        enq(0, y)
        enq(w - 1, y)
    head = 0
    while head < len(q):
        idx = q[head]
        head += 1
        x = idx % w
        y = idx // w
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if nx < 0 or ny < 0 or nx >= w or ny >= h:
                continue
            ni = ny * w + nx
            if comp[ni] or outside[ni]:
                continue
            outside[ni] = 1
            q.append(ni)
    filled = comp[:]
    for i in range(w * h):
        if not comp[i] and not outside[i]:
            filled[i] = 1
    return filled


def merge_interior(gray, filled, w, h):
    out = gray[:]
    for i, on in enumerate(filled):
        if not on:
            continue
        v = max(out[i], NEAR_ONE)
        out[i] = v
    return out


def comp_stats(comp, w, h):
    n = sum(comp)
    min_x, min_y, max_x, max_y = w, h, 0, 0
    for y in range(h):
        for x in range(w):
            if comp[y * w + x]:
                if x < min_x:
                    min_x = x
                if y < min_y:
                    min_y = y
                if x > max_x:
                    max_x = x
                if y > max_y:
                    max_y = y
    return n, (min_x, min_y, max_x - min_x + 1, max_y - min_y + 1)


def main():
    fuse, w, h = load_gray("c:/Users/akiyama/Project/oshi/.tmp-mask-report/fuse_mask.bin")
    win = point_window(w, h, POINT[0], POINT[1], WINDOW)
    c0, area = count_r_lt_half(fuse, w, h, win)
    comp = component_bits(fuse, w, h, POINT)
    if comp is None:
        print("no component")
        return
    cn, bbox = comp_stats(comp, w, h)
    filled = fill_holes(comp, w, h)
    interior = merge_interior(fuse, filled, w, h)
    c1, _ = count_r_lt_half(interior, w, h, win)
    holes_added = sum(filled) - sum(comp)
    print(f"session_mask fuse dbg-mask-1796020187011.jpg {w}x{h} point={POINT} window={win} area={area}")
    print(f"all_off R<0.5 count={c0}")
    print(f"interior_near R<0.5 count={c1}")
    print(f"component_px={cn} bbox_xywh={bbox} holes_filled_px={holes_added}")


if __name__ == "__main__":
    main()