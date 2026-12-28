"""
Fashion Store Management System - Backend Server
Written with Python standard library (http.server & sqlite3)
Supports full REST API, SQLite database persistence, and static web serving.
"""

import os
import hashlib
import secrets
import threading
import time
from contextlib import closing

SESSIONS = {}
LOCK = threading.Lock()
ROLES = {'admin', 'sales', 'warehouse'}
SALES = {'customers', 'invoices', 'returns'}
WAREHOUSE = {'categories', 'models', 'variants', 'imports', 'suppliers'}

def hash_password(value, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac('sha256', value.encode(), bytes.fromhex(salt), 600000)
    return 'pbkdf2$' + salt + '$' + digest.hex()

def invalidate(uid):
    with LOCK:
        for key, (owner, expiry) in list(SESSIONS.items()):
            if owner == uid or expiry <= time.monotonic():
                del SESSIONS[key]

def protected(method):
    def checked(self):
        path = urlparse(self.path).path
        if self.command == 'GET' and not path.startswith('/api/'):
            return method(self)
        if (self.command, path) != ('POST', '/api/auth/login'):
            parts = self.headers.get('Authorization', '').split()
            token = parts[1] if len(parts)==2 and parts[0].lower()=='bearer' else ''
            with LOCK:
                uid, expiry = SESSIONS.get(token, (None, 0))
            if expiry <= time.monotonic():
                return self._send_json({'error':'Cần đăng nhập hoặc phiên đã hết hạn.'},401)
            if path == '/api/auth/logout' and self.command == 'POST':
                with LOCK:
                    SESSIONS.pop(token, None)
                return self._send_json({'success':True})
            with closing(get_db()) as db:
                row = db.execute('SELECT user_id, username, full_name, dob, gender, phone, role, status FROM users WHERE user_id=?',(uid,)).fetchone()
            if not row or row['status'] != 'active' or row['role'] not in ROLES:
                invalidate(uid)
                return self._send_json({'error':'Phiên không còn hiệu lực.'},401)
            self.actor = dict(row)
            if path == '/api/auth/me' and self.command == 'GET':
                return self._send_json({'user':self.actor})
            role = row['role']
            resource = path[5:]
            allowed = (role == 'admin' or (role == 'warehouse' and resource in WAREHOUSE)
                       or (role == 'sales' and (resource in SALES or
                           (self.command == 'GET' and resource in {'categories','variants'}))))
            if not allowed:
                return self._send_json({'error':'Tài khoản không có quyền thực hiện thao tác này.'},403)
        try:
            return method(self)
        except (ValueError, UnicodeError):
            self._send_json({'error':'Nội dung JSON không hợp lệ.'},400)
    return checked

import json
import sqlite3
import datetime
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

DB_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fashion_store.db")
PUBLIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "public")

def get_db():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn

def init_db():
    conn = get_db()
    cursor = conn.cursor()

    # 1. Users / Employees table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        full_name TEXT NOT NULL,
        dob TEXT,
        gender TEXT,
        phone TEXT,
        role TEXT NOT NULL, -- 'admin', 'sales', 'warehouse'
        status TEXT DEFAULT 'active' -- 'active', 'locked'
    )
    """)

    # 2. Categories table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS categories (
        category_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT
    )
    """)

    # 3. Shirt Models table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS shirt_models (
        model_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category_id TEXT NOT NULL,
        brand TEXT,
        material TEXT,
        style TEXT,
        import_price REAL DEFAULT 0,
        sale_price REAL DEFAULT 0,
        description TEXT,
        image_url TEXT,
        status TEXT DEFAULT 'active', -- 'active', 'stopped' (ngừng kinh doanh)
        FOREIGN KEY (category_id) REFERENCES categories (category_id)
    )
    """)

    # 4. Product Variants table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS product_variants (
        variant_id TEXT PRIMARY KEY, -- Mã sản phẩm (SKU)
        model_id TEXT NOT NULL,
        size TEXT NOT NULL,
        color TEXT NOT NULL,
        stock_quantity INTEGER DEFAULT 0,
        status TEXT DEFAULT 'available', -- 'available' (còn hàng), 'out_of_stock' (hết hàng), 'stopped' (ngừng kinh doanh)
        import_date TEXT,
        FOREIGN KEY (model_id) REFERENCES shirt_models (model_id)
    )
    """)

    # 5. Customers table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS customers (
        customer_id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        dob TEXT,
        gender TEXT,
        phone TEXT UNIQUE,
        address TEXT,
        register_date TEXT,
        points INTEGER DEFAULT 0,
        status TEXT DEFAULT 'active' -- 'active', 'inactive' (ngừng hoạt động)
    )
    """)

    # 6. Suppliers table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS suppliers (
        supplier_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        phone TEXT,
        email TEXT,
        address TEXT
    )
    """)

    # 7. Import Receipts table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS import_receipts (
        receipt_id TEXT PRIMARY KEY,
        supplier_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        import_date TEXT NOT NULL,
        total_amount REAL DEFAULT 0,
        FOREIGN KEY (supplier_id) REFERENCES suppliers (supplier_id),
        FOREIGN KEY (user_id) REFERENCES users (user_id)
    )
    """)

    # 8. Import Details table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS import_details (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        receipt_id TEXT NOT NULL,
        variant_id TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        import_price REAL NOT NULL,
        FOREIGN KEY (receipt_id) REFERENCES import_receipts (receipt_id),
        FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id)
    )
    """)

    # 9. Invoices table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS invoices (
        invoice_id TEXT PRIMARY KEY,
        customer_id TEXT, -- Nullable for 'khách vãng lai'
        user_id TEXT NOT NULL,
        invoice_date TEXT NOT NULL,
        payment_method TEXT NOT NULL, -- 'Tiền mặt', 'Chuyển khoản', 'Thẻ'
        total_amount REAL DEFAULT 0,
        status TEXT DEFAULT 'paid', -- 'paid' (đã thanh toán), 'cancelled' (đã hủy), 'has_return' (có đổi trả)
        FOREIGN KEY (customer_id) REFERENCES customers (customer_id),
        FOREIGN KEY (user_id) REFERENCES users (user_id)
    )
    """)

    # 10. Invoice Details table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS invoice_details (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_id TEXT NOT NULL,
        variant_id TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        unit_price REAL NOT NULL,
        discount REAL DEFAULT 0,
        total_price REAL NOT NULL,
        FOREIGN KEY (invoice_id) REFERENCES invoices (invoice_id),
        FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id)
    )
    """)

    # 11. Returns table (Đổi trả)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS returns (
        return_id TEXT PRIMARY KEY,
        invoice_id TEXT NOT NULL,
        variant_id TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        reason TEXT,
        return_type TEXT NOT NULL, -- 'exchange' (Đổi), 'refund' (Trả hoàn tiền)
        return_date TEXT NOT NULL,
        user_id TEXT NOT NULL,
        refund_amount REAL DEFAULT 0,
        FOREIGN KEY (invoice_id) REFERENCES invoices (invoice_id),
        FOREIGN KEY (variant_id) REFERENCES product_variants (variant_id),
        FOREIGN KEY (user_id) REFERENCES users (user_id)
    )
    """)

    conn.commit()
    seed_initial_data(conn)
    for uid, pwd in conn.execute("SELECT user_id,password FROM users").fetchall():
        if not pwd.startswith('pbkdf2$') or len(pwd.split('$')) != 3:
            conn.execute('UPDATE users SET password=? WHERE user_id=?',(hash_password(pwd),uid))
    conn.commit()
    conn.close()

def seed_initial_data(conn):
    cursor = conn.cursor()

    # Check if data already exists
    cursor.execute("SELECT COUNT(*) FROM users")
    if cursor.fetchone()[0] > 0:
        return

    # 1. Default Users
    users = [
        ('NV001', 'admin', 'admin123', 'Admin', '1990-05-15', 'Nam', '0901234567', 'admin', 'active'),
        ('NV002', 'banhang', 'sales123', 'Bán Hàng', '1996-08-20', 'Nữ', '0912345678', 'sales', 'active'),
        ('NV003', 'thukho', 'kho123', 'Thủ Kho', '1993-11-10', 'Nam', '0923456789', 'warehouse', 'active'),
    ]
    cursor.executemany("INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", users)

    # 2. Categories
    categories = [
        ('DM-THUN', 'Áo Thun', 'Áo thun cotton thoáng mát, form rộng và ôm body phong cách trẻ trung'),
        ('DM-SOMI', 'Áo Sơ Mi', 'Áo sơ mi công sở, sơ mi họa tiết vải lụa, bamboo chống nhăn cao cấp'),
        ('DM-KHOAC', 'Áo Khoác', 'Áo khoác gió, áo khoác bomber, áo khoác dạ ấm áp thời thượng'),
        ('DM-POLO', 'Áo Polo', 'Áo thun polo có cổ lịch lãm, chất liệu gai cá sấu co giãn tốt'),
        ('DM-LEN', 'Áo Len', 'Áo len dệt kim mỏng nhẹ, giữ ấm thời trang mùa đông'),
        ('DM-VEST', 'Áo Vest', 'Áo vest blazer lịch lãm sang trọng dành cho quý ông & quý cô')
    ]
    cursor.executemany("INSERT INTO categories VALUES (?, ?, ?)", categories)

    # 3. Suppliers
    suppliers = [
        ('NCC001', 'Tổng Công Ty May Việt Tiến', '02838640800', 'viettien@fashion.vn', '7 Lê Minh Xuân, P.7, Q.Tân Bình, TP.HCM'),
        ('NCC002', 'Công Ty May 10', '02438276923', 'may10@garment.vn', 'Sài Đồng, Long Biên, Hà Nội'),
        ('NCC003', 'Thời Trang An Phước Group', '02838350059', 'contact@anphuoc.com.vn', '100/11-12 An Dương Vương, P.9, Q.5, TP.HCM'),
        ('NCC004', 'Dệt May Phong Phú', '02838963533', 'phongphu@textile.vn', '48 Tăng Nhơn Phú, P.Tăng Nhơn Phú B, TP.Thủ Đức')
    ]
    cursor.executemany("INSERT INTO suppliers VALUES (?, ?, ?, ?, ?)", suppliers)

    # 4. Customers
    # Special Walk-in customer record
    customers = [
        ('KH000', 'Khách vãng lai', '2000-01-01', 'Khác', '0000000000', 'Mua tại quầy', '2026-01-01', 0, 'active'),
        ('KH001', 'Hoàng Minh Tuấn', '1995-04-12', 'Nam', '0988112233', '123 Cầu Giấy, Hà Nội', '2026-01-10', 125, 'active'),
        ('KH002', 'Phạm Mai Linh', '1998-09-25', 'Nữ', '0977223344', '45 Hai Bà Trưng, Q.1, TP.HCM', '2026-01-15', 340, 'active'),
        ('KH003', 'Đặng Quốc Anh', '1992-12-05', 'Nam', '0966334455', '88 Nguyễn Trãi, Thanh Xuân, Hà Nội', '2026-02-01', 80, 'active'),
        ('KH004', 'Vũ Bích Ngọc', '2001-03-18', 'Nữ', '0944556677', '12 Lê Duẩn, Đà Nẵng', '2026-02-20', 210, 'active'),
        ('KH005', 'Ngô Kiến Huy', '1997-07-30', 'Nam', '0933778899', '250 Cách Mạng Tháng 8, TP.HCM', '2026-03-01', 45, 'active')
    ]
    cursor.executemany("INSERT INTO customers VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", customers)

    # 5. Shirt Models
    shirt_models = [
        ('MA001', 'Áo Sơ Mi Nam Bamboo Chống Nhăn', 'DM-SOMI', 'Việt Tiến', 'Sợi tre Bamboo 100%', 'Slim fit ôm vừa', 220000, 399000, 'Áo sơ mi công sở chất liệu sợi tre mềm mại, thoáng mát tự nhiên, chống tia UV và chống nhăn vượt trội.', 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=600&auto=format&fit=crop&q=80', 'active'),
        ('MA002', 'Áo Thun Nam Cổ Tròn Cotton Compact', 'DM-THUN', 'Coolmate', '100% Cotton Compact 220gsm', 'Regular thoải mái', 85000, 189000, 'Áo phông nam dệt từ sợi bông chải kỹ, mềm mịn không xù lông, thấm hút mồ hôi cực tốt suốt ngày dài.', 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=600&auto=format&fit=crop&q=80', 'active'),
        ('MA003', 'Áo Polo Thể Thao Pique Co Giãn', 'DM-POLO', 'An Phước', 'Vải cá sấu Poly-Spandex', 'Classic fit sang trọng', 160000, 329000, 'Áo thun có cổ polo lịch thiệp, bo cổ dệt tinh xảo, thích hợp mặc đi làm, đi chơi hay đánh golf.', 'https://images.unsplash.com/photo-1586363104862-3a5e2ab60d99?w=600&auto=format&fit=crop&q=80', 'active'),
        ('MA004', 'Áo Khoác Gió Nam Nữ 2 Lớp Chống Nước', 'DM-KHOAC', 'May 10', 'Vải Polyester tráng bạc', 'Unisex thể thao', 190000, 350000, 'Áo khoác gió cản gió 100%, chống nước mưa nhẹ, có mũ trùm đầu tiện lợi và túi kéo khoá bảo mật.', 'https://images.unsplash.com/photo-1544441893-675973e31985?w=600&auto=format&fit=crop&q=80', 'active'),
        ('MA005', 'Áo Len Cổ Lọ Dệt Kim Hàn Quốc', 'DM-LEN', 'Phong Phú', 'Len Wool pha Acrylic ấm áp', 'Hàn Quốc trẻ trung', 175000, 320000, 'Áo len cổ lọ phong cách mùa đông Hàn Quốc ấm áp, sợi len mềm không dặm ngứa da.', 'https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=600&auto=format&fit=crop&q=80', 'active'),
        ('MA006', 'Áo Vest Nam Blazer Công Sở Cao Cấp', 'DM-VEST', 'Việt Tiến', 'Kaki dạ pha Wool cao cấp', 'Modern British', 450000, 890000, 'Áo vest blazer lịch thiệp, may 2 lớp lót lụa cao cấp, đường kim mũi chỉ chuẩn may đo.', 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?w=600&auto=format&fit=crop&q=80', 'active')
    ]
    cursor.executemany("INSERT INTO shirt_models VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", shirt_models)

    # 6. Product Variants
    variants = [
        # MA001
        ('SP-MA001-W-M', 'MA001', 'M', 'Trắng', 25, 'available', '2026-01-10'),
        ('SP-MA001-W-L', 'MA001', 'L', 'Trắng', 30, 'available', '2026-01-10'),
        ('SP-MA001-W-XL', 'MA001', 'XL', 'Trắng', 15, 'available', '2026-01-10'),
        ('SP-MA001-B-M', 'MA001', 'M', 'Xanh Biển', 20, 'available', '2026-01-12'),
        ('SP-MA001-B-L', 'MA001', 'L', 'Xanh Biển', 18, 'available', '2026-01-12'),

        # MA002
        ('SP-MA002-BLK-M', 'MA002', 'M', 'Đen', 40, 'available', '2026-01-15'),
        ('SP-MA002-BLK-L', 'MA002', 'L', 'Đen', 35, 'available', '2026-01-15'),
        ('SP-MA002-WHT-M', 'MA002', 'M', 'Trắng', 30, 'available', '2026-01-15'),
        ('SP-MA002-WHT-L', 'MA002', 'L', 'Trắng', 4, 'available', '2026-01-15'), # sắp hết hàng
        ('SP-MA002-GRY-XL', 'MA002', 'XL', 'Xám Tiêu', 2, 'available', '2026-01-15'), # sắp hết hàng

        # MA003
        ('SP-MA003-NVY-M', 'MA003', 'M', 'Xanh Navy', 22, 'available', '2026-02-01'),
        ('SP-MA003-NVY-L', 'MA003', 'L', 'Xanh Navy', 25, 'available', '2026-02-01'),
        ('SP-MA003-RED-M', 'MA003', 'M', 'Đỏ Đô', 14, 'available', '2026-02-01'),
        ('SP-MA003-RED-L', 'MA003', 'L', 'Đỏ Đô', 0, 'out_of_stock', '2026-02-01'), # hết hàng

        # MA004
        ('SP-MA004-BLK-L', 'MA004', 'L', 'Đen Gió', 15, 'available', '2026-02-10'),
        ('SP-MA004-BEI-M', 'MA004', 'M', 'Be Sữa', 12, 'available', '2026-02-10'),

        # MA005
        ('SP-MA005-BRN-M', 'MA005', 'M', 'Nâu Tây', 8, 'available', '2025-11-20'), # tồn kho lâu > 60 ngày
        ('SP-MA005-BRN-L', 'MA005', 'L', 'Nâu Tây', 6, 'available', '2025-11-20'),

        # MA006
        ('SP-MA006-NVY-M', 'MA006', 'M', 'Xanh Đen', 5, 'available', '2026-02-15'),
        ('SP-MA006-NVY-L', 'MA006', 'L', 'Xanh Đen', 7, 'available', '2026-02-15')
    ]
    cursor.executemany("INSERT INTO product_variants VALUES (?, ?, ?, ?, ?, ?, ?)", variants)

    # 7. Sample Import Receipts
    imports = [
        ('PN001', 'NCC001', 'NV003', '2026-01-10 09:30:00', 23700000),
        ('PN002', 'NCC002', 'NV003', '2026-01-15 14:15:00', 10285000),
        ('PN003', 'NCC003', 'NV003', '2026-02-01 10:00:00', 9760000)
    ]
    cursor.executemany("INSERT INTO import_receipts VALUES (?, ?, ?, ?, ?)", imports)

    import_details = [
        # PN001
        (1, 'PN001', 'SP-MA001-W-M', 30, 220000),
        (2, 'PN001', 'SP-MA001-W-L', 35, 220000),
        (3, 'PN001', 'SP-MA001-W-XL', 20, 220000),
        (4, 'PN001', 'SP-MA001-B-M', 25, 220000),
        # PN002
        (5, 'PN002', 'SP-MA002-BLK-M', 45, 85000),
        (6, 'PN002', 'SP-MA002-BLK-L', 40, 85000),
        (7, 'PN002', 'SP-MA002-WHT-M', 35, 85000),
        # PN003
        (8, 'PN003', 'SP-MA003-NVY-M', 25, 160000),
        (9, 'PN003', 'SP-MA003-NVY-L', 28, 160000),
        (10, 'PN003', 'SP-MA003-RED-M', 15, 160000)
    ]
    cursor.executemany("INSERT INTO import_details VALUES (?, ?, ?, ?, ?)", import_details)

    # 8. Sample Sales Invoices
    today = datetime.date.today()
    invoices = [
        ('HD001', 'KH001', 'NV002', (today - datetime.timedelta(days=5)).strftime('%Y-%m-%d 10:15:00'), 'Tiền mặt', 798000, 'paid'),
        ('HD002', 'KH002', 'NV002', (today - datetime.timedelta(days=3)).strftime('%Y-%m-%d 15:40:00'), 'Chuyển khoản', 518000, 'paid'),
        ('HD003', 'KH000', 'NV002', (today - datetime.timedelta(days=1)).strftime('%Y-%m-%d 18:20:00'), 'Tiền mặt', 329000, 'paid'),
        ('HD004', 'KH004', 'NV002', today.strftime('%Y-%m-%d 11:05:00'), 'Thẻ', 1289000, 'paid')
    ]
    cursor.executemany("INSERT INTO invoices VALUES (?, ?, ?, ?, ?, ?, ?)", invoices)

    invoice_details = [
        # HD001
        (1, 'HD001', 'SP-MA001-W-M', 2, 399000, 0, 798000),
        # HD002
        (2, 'HD002', 'SP-MA002-BLK-M', 1, 189000, 0, 189000),
        (3, 'HD002', 'SP-MA003-NVY-M', 1, 329000, 0, 329000),
        # HD003
        (4, 'HD003', 'SP-MA003-NVY-L', 1, 329000, 0, 329000),
        # HD004
        (5, 'HD004', 'SP-MA001-W-L', 1, 399000, 0, 399000),
        (6, 'HD004', 'SP-MA006-NVY-M', 1, 890000, 0, 890000)
    ]
    cursor.executemany("INSERT INTO invoice_details VALUES (?, ?, ?, ?, ?, ?, ?)", invoice_details)

    conn.commit()

class RequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PUBLIC_DIR, **kwargs)

    def _send_json(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        self.end_headers()
        self.wfile.write(json.dumps(data, ensure_ascii=False).encode('utf-8'))

    def _read_body(self):
        content_length = int(self.headers.get('Content-Length', 0))
        if content_length > 0:
            body = self.rfile.read(content_length).decode('utf-8')
            data = json.loads(body)
            if not isinstance(data,dict):
                raise ValueError()
            return data
        return {}

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        self.end_headers()

    @protected
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        query = parse_qs(parsed.query)

        if not path.startswith('/api/'):
            return super().do_GET()

        conn = get_db()
        cursor = conn.cursor()

        try:
            # 1. Dashboard Overview Stats
            if path == '/api/stats':
                cursor.execute("SELECT COUNT(*) FROM shirt_models WHERE status != 'stopped'")
                total_models = cursor.fetchone()[0]

                cursor.execute("SELECT COALESCE(SUM(stock_quantity), 0) FROM product_variants WHERE status != 'stopped'")
                total_stock = cursor.fetchone()[0]

                cursor.execute("SELECT COUNT(*) FROM customers WHERE customer_id != 'KH000' AND status = 'active'")
                total_customers = cursor.fetchone()[0]

                cursor.execute("SELECT COALESCE(SUM(total_amount), 0) FROM invoices WHERE status = 'paid'")
                total_revenue = cursor.fetchone()[0]

                cursor.execute("SELECT COUNT(*) FROM product_variants WHERE stock_quantity < 5 AND status != 'stopped'")
                low_stock_count = cursor.fetchone()[0]

                cursor.execute("SELECT COUNT(*) FROM invoices")
                total_invoices = cursor.fetchone()[0]

                self._send_json({
                    'total_models': total_models,
                    'total_stock': total_stock,
                    'total_customers': total_customers,
                    'total_revenue': total_revenue,
                    'low_stock_count': low_stock_count,
                    'total_invoices': total_invoices
                })

            # 2. Categories
            elif path == '/api/categories':
                cursor.execute("""
                SELECT c.*, COUNT(m.model_id) as model_count 
                FROM categories c 
                LEFT JOIN shirt_models m ON c.category_id = m.category_id 
                GROUP BY c.category_id
                ORDER BY c.category_id
                """)
                rows = [dict(r) for r in cursor.fetchall()]
                self._send_json(rows)

            # 3. Models
            elif path == '/api/models':
                cat_filter = query.get('category_id', [None])[0]
                sql = """
                SELECT m.*, c.name as category_name, 
                       COALESCE(SUM(v.stock_quantity), 0) as total_stock,
                       COUNT(v.variant_id) as variant_count
                FROM shirt_models m
                LEFT JOIN categories c ON m.category_id = c.category_id
                LEFT JOIN product_variants v ON m.model_id = v.model_id
                """
                params = []
                if cat_filter:
                    sql += " WHERE m.category_id = ?"
                    params.append(cat_filter)
                sql += " GROUP BY m.model_id ORDER BY m.model_id DESC"
                cursor.execute(sql, params)
                models = [dict(r) for r in cursor.fetchall()]

                # Fetch variants for each model
                for m in models:
                    cursor.execute("""
                    SELECT * FROM product_variants 
                    WHERE model_id = ? 
                    ORDER BY size, color
                    """, (m['model_id'],))
                    m['variants'] = [dict(v) for v in cursor.fetchall()]

                self._send_json(models)

            # 4. Product Variants (Single list for POS & Inventory)
            elif path == '/api/variants':
                model_id = query.get('model_id', [None])[0]
                sql = """
                SELECT v.*, m.name as model_name, m.brand, m.sale_price, m.import_price, m.image_url, c.name as category_name
                FROM product_variants v
                JOIN shirt_models m ON v.model_id = m.model_id
                JOIN categories c ON m.category_id = c.category_id
                """
                params = []
                if model_id:
                    sql += " WHERE v.model_id = ?"
                    params.append(model_id)
                sql += " ORDER BY m.name, v.size"
                cursor.execute(sql, params)
                rows = [dict(r) for r in cursor.fetchall()]
                self._send_json(rows)

            # 5. Customers
            elif path == '/api/customers':
                q = query.get('q', [None])[0]
                sql = """
                SELECT c.*, 
                       (SELECT COUNT(*) FROM invoices i WHERE i.customer_id = c.customer_id) as invoice_count,
                       (SELECT COALESCE(SUM(total_amount), 0) FROM invoices i WHERE i.customer_id = c.customer_id AND i.status != 'cancelled') as total_spent
                FROM customers c
                WHERE 1=1
                """
                params = []
                if q:
                    sql += " AND (c.full_name LIKE ? OR c.phone LIKE ? OR c.customer_id LIKE ?)"
                    params.extend([f"%{q}%", f"%{q}%", f"%{q}%"])
                sql += " ORDER BY c.customer_id DESC"
                cursor.execute(sql, params)
                rows = [dict(r) for r in cursor.fetchall()]
                self._send_json(rows)

            # 6. Suppliers
            elif path == '/api/suppliers':
                cursor.execute("""
                SELECT s.*, 
                       COUNT(r.receipt_id) as import_count,
                       COALESCE(SUM(r.total_amount), 0) as total_import_value
                FROM suppliers s
                LEFT JOIN import_receipts r ON s.supplier_id = r.supplier_id
                GROUP BY s.supplier_id
                ORDER BY s.supplier_id
                """)
                rows = [dict(r) for r in cursor.fetchall()]
                self._send_json(rows)

            # 7. Import Receipts
            elif path == '/api/imports':
                cursor.execute("""
                SELECT r.*, s.name as supplier_name, u.full_name as staff_name
                FROM import_receipts r
                JOIN suppliers s ON r.supplier_id = s.supplier_id
                JOIN users u ON r.user_id = u.user_id
                ORDER BY r.import_date DESC
                """)
                imports = [dict(r) for r in cursor.fetchall()]
                for imp in imports:
                    cursor.execute("""
                    SELECT d.*, v.size, v.color, m.name as model_name
                    FROM import_details d
                    JOIN product_variants v ON d.variant_id = v.variant_id
                    JOIN shirt_models m ON v.model_id = m.model_id
                    WHERE d.receipt_id = ?
                    """, (imp['receipt_id'],))
                    imp['details'] = [dict(d) for d in cursor.fetchall()]
                self._send_json(imports)

            # 8. Invoices
            elif path == '/api/invoices':
                invoice_id = query.get('id', [None])[0]
                if invoice_id:
                    cursor.execute("""
                    SELECT i.*, 
                           COALESCE(c.full_name, 'Khách vãng lai') as customer_name,
                           c.phone as customer_phone,
                           c.points as customer_points,
                           u.full_name as staff_name
                    FROM invoices i
                    LEFT JOIN customers c ON i.customer_id = c.customer_id
                    JOIN users u ON i.user_id = u.user_id
                    WHERE i.invoice_id = ?
                    """, (invoice_id,))
                    row = cursor.fetchone()
                    if not row:
                        return self._send_json({'error': 'Không tìm thấy hóa đơn'}, 404)
                    inv = dict(row)
                    cursor.execute("""
                    SELECT d.*, v.size, v.color, m.name as model_name, m.brand, m.image_url
                    FROM invoice_details d
                    JOIN product_variants v ON d.variant_id = v.variant_id
                    JOIN shirt_models m ON v.model_id = m.model_id
                    WHERE d.invoice_id = ?
                    """, (inv['invoice_id'],))
                    inv['details'] = [dict(d) for d in cursor.fetchall()]
                    return self._send_json(inv)

                cursor.execute("""
                SELECT i.*, 
                       COALESCE(c.full_name, 'Khách vãng lai') as customer_name,
                       c.phone as customer_phone,
                       u.full_name as staff_name
                FROM invoices i
                LEFT JOIN customers c ON i.customer_id = c.customer_id
                JOIN users u ON i.user_id = u.user_id
                ORDER BY i.invoice_date DESC
                """)
                invoices = [dict(r) for r in cursor.fetchall()]
                for inv in invoices:
                    cursor.execute("""
                    SELECT d.*, v.size, v.color, m.name as model_name
                    FROM invoice_details d
                    JOIN product_variants v ON d.variant_id = v.variant_id
                    JOIN shirt_models m ON v.model_id = m.model_id
                    WHERE d.invoice_id = ?
                    """, (inv['invoice_id'],))
                    inv['details'] = [dict(d) for d in cursor.fetchall()]
                self._send_json(invoices)

            # 9. Returns (Phiếu đổi trả)
            elif path == '/api/returns':
                cursor.execute("""
                SELECT rt.*, i.invoice_date, c.full_name as customer_name, c.customer_id,
                       u.full_name as staff_name, v.size, v.color, m.name as model_name
                FROM returns rt
                JOIN invoices i ON rt.invoice_id = i.invoice_id
                LEFT JOIN customers c ON i.customer_id = c.customer_id
                JOIN users u ON rt.user_id = u.user_id
                JOIN product_variants v ON rt.variant_id = v.variant_id
                JOIN shirt_models m ON v.model_id = m.model_id
                ORDER BY rt.return_date DESC
                """)
                returns = [dict(r) for r in cursor.fetchall()]
                self._send_json(returns)

            # 10. Reports
            elif path == '/api/reports':
                period = query.get('period', ['month'])[0] # 'day', 'week', 'month', 'quarter', 'all'
                
                # Best sellers
                cursor.execute("""
                SELECT m.model_id, m.name, m.brand, m.sale_price, c.name as category_name,
                       SUM(d.quantity) as total_sold,
                       SUM(d.total_price) as total_revenue
                FROM invoice_details d
                JOIN product_variants v ON d.variant_id = v.variant_id
                JOIN shirt_models m ON v.model_id = m.model_id
                JOIN categories c ON m.category_id = c.category_id
                JOIN invoices i ON d.invoice_id = i.invoice_id
                WHERE i.status != 'cancelled'
                GROUP BY m.model_id
                ORDER BY total_sold DESC
                LIMIT 10
                """)
                bestsellers = [dict(r) for r in cursor.fetchall()]

                # Revenue over time
                cursor.execute("""
                SELECT substr(invoice_date, 1, 10) as date,
                       COUNT(invoice_id) as order_count,
                       SUM(total_amount) as daily_revenue
                FROM invoices
                WHERE status != 'cancelled'
                GROUP BY substr(invoice_date, 1, 10)
                ORDER BY date DESC
                LIMIT 30
                """)
                revenue_chart = [dict(r) for r in cursor.fetchall()]

                # Low stock items (< 5)
                cursor.execute("""
                SELECT v.*, m.name as model_name, m.brand, c.name as category_name
                FROM product_variants v
                JOIN shirt_models m ON v.model_id = m.model_id
                JOIN categories c ON m.category_id = c.category_id
                WHERE v.stock_quantity < 5 AND v.status != 'stopped'
                ORDER BY v.stock_quantity ASC
                """)
                low_stock = [dict(r) for r in cursor.fetchall()]

                # Slow moving inventory (stock > 0 and (no sales or older import))
                cursor.execute("""
                SELECT v.*, m.name as model_name, m.brand, m.sale_price,
                       COALESCE((SELECT SUM(quantity) FROM invoice_details WHERE variant_id = v.variant_id), 0) as sold_count
                FROM product_variants v
                JOIN shirt_models m ON v.model_id = m.model_id
                WHERE v.stock_quantity > 0 AND v.status != 'stopped'
                ORDER BY sold_count ASC, v.import_date ASC
                LIMIT 10
                """)
                slow_moving = [dict(r) for r in cursor.fetchall()]

                # Top customers
                cursor.execute("""
                SELECT c.*, 
                       COUNT(i.invoice_id) as order_count,
                       COALESCE(SUM(i.total_amount), 0) as total_spent
                FROM customers c
                JOIN invoices i ON c.customer_id = i.customer_id
                WHERE c.customer_id != 'KH000' AND i.status != 'cancelled'
                GROUP BY c.customer_id
                ORDER BY total_spent DESC
                LIMIT 10
                """)
                top_customers = [dict(r) for r in cursor.fetchall()]

                # Supplier import stats
                cursor.execute("""
                SELECT s.supplier_id, s.name, s.phone,
                       COUNT(r.receipt_id) as receipt_count,
                       COALESCE(SUM(r.total_amount), 0) as total_spent
                FROM suppliers s
                LEFT JOIN import_receipts r ON s.supplier_id = r.supplier_id
                GROUP BY s.supplier_id
                ORDER BY total_spent DESC
                """)
                supplier_stats = [dict(r) for r in cursor.fetchall()]

                self._send_json({
                    'bestsellers': bestsellers,
                    'revenue_chart': revenue_chart,
                    'low_stock': low_stock,
                    'slow_moving': slow_moving,
                    'top_customers': top_customers,
                    'supplier_stats': supplier_stats
                })

            # 11. Users
            elif path == '/api/users':
                cursor.execute("""
                SELECT user_id, username, full_name, dob, gender, phone, role, status
                FROM users
                ORDER BY user_id
                """)
                rows = [dict(r) for r in cursor.fetchall()]
                self._send_json(rows)

            else:
                self._send_json({'error': 'Endpoint not found'}, 404)

        except Exception as e:
            self._send_json({'error': str(e)}, 500)
        finally:
            conn.close()

    @protected
    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path
        body = self._read_body()

        conn = get_db()
        cursor = conn.cursor()

        try:
            # 1. Login
            if path == '/api/auth/login':
                name, pwd = body.get('username'), body.get('password')
                if not isinstance(name,str) or not name.strip() or not isinstance(pwd,str) or not pwd.strip():
                    return self._send_json({'error':'Vui lòng nhập tài khoản và mật khẩu.'},400)
                name = name.strip().lower()
                alias = {'sales1':'banhang','kho1':'thukho'}.get(name,name)
                row = conn.execute("SELECT * FROM users WHERE lower(username) IN (?,?) ORDER BY lower(username)=? DESC LIMIT 1",(name,alias,name)).fetchone()
                stored = row['password'] if row else 'pbkdf2$'+'0'*32+'$'+'0'*64
                match = secrets.compare_digest(hash_password(pwd,stored.split('$')[1]),stored)
                if not row or not match:
                    return self._send_json({'error':'Tên đăng nhập hoặc mật khẩu không chính xác!'},401)
                if row['status'] != 'active' or row['role'] not in ROLES:
                    return self._send_json({'error':'Tài khoản bị khóa hoặc chưa được cấp quyền.'},403)
                user = {k:row[k] for k in ('user_id','username','full_name','dob','gender','phone','role','status')}
                token = secrets.token_urlsafe(32)
                invalidate(None)
                with LOCK:
                    SESSIONS[token] = (user['user_id'], time.monotonic()+28800)
                return self._send_json({'user':user,'token':token,'expires_in':28800})

            # 2. Add Category
            elif path == '/api/categories':
                cat_id = body.get('category_id') or f"DM{int(datetime.datetime.now().timestamp())%10000}"
                name = body.get('name')
                desc = body.get('description', '')
                if not name:
                    return self._send_json({'error': 'Vui lòng nhập tên danh mục'}, 400)
                cursor.execute("INSERT INTO categories VALUES (?, ?, ?)", (cat_id, name, desc))
                conn.commit()
                return self._send_json({'success': True, 'category_id': cat_id})

            # 3. Add Shirt Model with initial variants
            elif path == '/api/models':
                model_id = body.get('model_id') or f"MA{int(datetime.datetime.now().timestamp())%10000:04d}"
                name = body.get('name')
                cat_id = body.get('category_id')
                brand = body.get('brand', '')
                material = body.get('material', '')
                style = body.get('style', '')
                import_price = float(body.get('import_price', 0))
                sale_price = float(body.get('sale_price', 0))
                description = body.get('description', '')
                image_url = body.get('image_url') or 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=600'
                variants = body.get('variants', [])

                if not name or not cat_id:
                    return self._send_json({'error': 'Tên mẫu áo và danh mục là bắt buộc!'}, 400)

                cursor.execute("""
                INSERT INTO shirt_models (model_id, name, category_id, brand, material, style, import_price, sale_price, description, image_url, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
                """, (model_id, name, cat_id, brand, material, style, import_price, sale_price, description, image_url))

                # Insert variants
                today_str = datetime.date.today().strftime('%Y-%m-%d')
                for v in variants:
                    v_id = v.get('variant_id') or f"SP-{model_id}-{v.get('size')}-{v.get('color')}"
                    size = v.get('size', 'M')
                    color = v.get('color', 'Trắng')
                    stock = int(v.get('stock_quantity', 0))
                    status = 'available' if stock > 0 else 'out_of_stock'
                    cursor.execute("""
                    INSERT INTO product_variants (variant_id, model_id, size, color, stock_quantity, status, import_date)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """, (v_id, model_id, size, color, stock, status, today_str))

                conn.commit()
                return self._send_json({'success': True, 'model_id': model_id})

            # 4. Add Variant to existing model
            elif path == '/api/variants':
                model_id = body.get('model_id')
                size = body.get('size')
                color = body.get('color')
                stock = int(body.get('stock_quantity', 0))
                variant_id = body.get('variant_id') or f"SP-{model_id}-{size}-{color}"
                status = 'available' if stock > 0 else 'out_of_stock'
                today_str = datetime.date.today().strftime('%Y-%m-%d')

                cursor.execute("""
                INSERT INTO product_variants (variant_id, model_id, size, color, stock_quantity, status, import_date)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, (variant_id, model_id, size, color, stock, status, today_str))
                conn.commit()
                return self._send_json({'success': True, 'variant_id': variant_id})

            # 5. Add Customer (Đăng ký làm thẻ thành viên)
            elif path == '/api/customers':
                cust_id = body.get('customer_id') or f"KH{int(datetime.datetime.now().timestamp())%100000:05d}"
                full_name = body.get('full_name')
                dob = body.get('dob')
                gender = body.get('gender', 'Nam')
                phone = body.get('phone')
                address = body.get('address', '')
                reg_date = datetime.date.today().strftime('%Y-%m-%d')
                points = 0

                if not full_name or not phone:
                    return self._send_json({'error': 'Họ tên và số điện thoại là bắt buộc!'}, 400)

                cursor.execute("SELECT customer_id FROM customers WHERE phone = ?", (phone,))
                if cursor.fetchone():
                    return self._send_json({'error': f'Số điện thoại {phone} đã được đăng ký thành viên!'}, 400)

                cursor.execute("""
                INSERT INTO customers (customer_id, full_name, dob, gender, phone, address, register_date, points, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
                """, (cust_id, full_name, dob, gender, phone, address, reg_date, points))
                conn.commit()
                return self._send_json({'success': True, 'customer_id': cust_id})

            # 6. Add Supplier
            elif path == '/api/suppliers':
                sup_id = body.get('supplier_id') or f"NCC{int(datetime.datetime.now().timestamp())%10000:04d}"
                name = body.get('name')
                phone = body.get('phone', '')
                email = body.get('email', '')
                address = body.get('address', '')

                if not name:
                    return self._send_json({'error': 'Tên nhà cung cấp là bắt buộc!'}, 400)

                cursor.execute("""
                INSERT INTO suppliers (supplier_id, name, phone, email, address)
                VALUES (?, ?, ?, ?, ?)
                """, (sup_id, name, phone, email, address))
                conn.commit()
                return self._send_json({'success': True, 'supplier_id': sup_id})

            # 7. Create Import Receipt (Nhập hàng)
            elif path == '/api/imports':
                sup_id = body.get('supplier_id')
                user_id = self.actor['user_id']
                items = body.get('items', []) # [{variant_id, quantity, import_price}]

                if not sup_id or not items:
                    return self._send_json({'error': 'Vui lòng chọn nhà cung cấp và ít nhất 1 sản phẩm nhập!'}, 400)

                receipt_id = f"PN{int(datetime.datetime.now().timestamp())%1000000:06d}"
                import_date = datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')

                total_amount = sum(float(it['quantity']) * float(it['import_price']) for it in items)

                cursor.execute("""
                INSERT INTO import_receipts (receipt_id, supplier_id, user_id, import_date, total_amount)
                VALUES (?, ?, ?, ?, ?)
                """, (receipt_id, sup_id, user_id, import_date, total_amount))

                for it in items:
                    v_id = it['variant_id']
                    qty = int(it['quantity'])
                    price = float(it['import_price'])

                    cursor.execute("""
                    INSERT INTO import_details (receipt_id, variant_id, quantity, import_price)
                    VALUES (?, ?, ?, ?)
                    """, (receipt_id, v_id, qty, price))

                    # Automatically increase stock quantity and update status if was out of stock
                    cursor.execute("""
                    UPDATE product_variants 
                    SET stock_quantity = stock_quantity + ?,
                        status = CASE WHEN stock_quantity + ? > 0 AND status = 'out_of_stock' THEN 'available' ELSE status END
                    WHERE variant_id = ?
                    """, (qty, qty, v_id))

                conn.commit()
                return self._send_json({'success': True, 'receipt_id': receipt_id, 'total_amount': total_amount})

            # 8. Create Sales Invoice (Bán hàng POS)
            elif path == '/api/invoices':
                customer_id = body.get('customer_id') or 'KH000' # 'KH000' if walk-in customer
                user_id = self.actor['user_id']
                payment_method = body.get('payment_method', 'Tiền mặt')
                items = body.get('items', []) # [{variant_id, quantity, unit_price, discount}]

                if not items:
                    return self._send_json({'error': 'Giỏ hàng trống!'}, 400)

                # Check inventory availability before proceeding
                for it in items:
                    v_id = it['variant_id']
                    req_qty = int(it['quantity'])
                    cursor.execute("SELECT stock_quantity, status FROM product_variants WHERE variant_id = ?", (v_id,))
                    row = cursor.fetchone()
                    if not row:
                        return self._send_json({'error': f'Không tìm thấy sản phẩm {v_id}'}, 400)
                    if row['stock_quantity'] < req_qty:
                        return self._send_json({'error': f'Sản phẩm {v_id} không đủ tồn kho (Còn lại: {row["stock_quantity"]}, yêu cầu: {req_qty})'}, 400)

                invoice_id = f"HD{int(datetime.datetime.now().timestamp())%1000000:06d}"
                invoice_date = datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')

                total_amount = 0
                for it in items:
                    qty = int(it['quantity'])
                    price = float(it['unit_price'])
                    disc = float(it.get('discount', 0))
                    line_total = (qty * price) - disc
                    total_amount += line_total

                cursor.execute("""
                INSERT INTO invoices (invoice_id, customer_id, user_id, invoice_date, payment_method, total_amount, status)
                VALUES (?, ?, ?, ?, ?, ?, 'paid')
                """, (invoice_id, customer_id, user_id, invoice_date, payment_method, total_amount))

                for it in items:
                    v_id = it['variant_id']
                    qty = int(it['quantity'])
                    price = float(it['unit_price'])
                    disc = float(it.get('discount', 0))
                    line_total = (qty * price) - disc

                    cursor.execute("""
                    INSERT INTO invoice_details (invoice_id, variant_id, quantity, unit_price, discount, total_price)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """, (invoice_id, v_id, qty, price, disc, line_total))

                    # Deduct stock
                    cursor.execute("""
                    UPDATE product_variants
                    SET stock_quantity = stock_quantity - ?,
                        status = CASE WHEN stock_quantity - ? <= 0 THEN 'out_of_stock' ELSE status END
                    WHERE variant_id = ?
                    """, (qty, qty, v_id))

                # Add loyalty points for member card (10,000 VND = 1 point)
                if customer_id and customer_id != 'KH000':
                    earned_points = int(total_amount // 10000)
                    cursor.execute("""
                    UPDATE customers 
                    SET points = points + ? 
                    WHERE customer_id = ?
                    """, (earned_points, customer_id))

                conn.commit()
                return self._send_json({'success': True, 'invoice_id': invoice_id, 'total_amount': total_amount})

            # 9. Process Return / Exchange (Đổi trả sản phẩm)
            elif path == '/api/returns':
                invoice_id = body.get('invoice_id')
                variant_id = body.get('variant_id')
                quantity = int(body.get('quantity', 1))
                reason = body.get('reason', '')
                return_type = body.get('return_type', 'refund') # 'exchange' or 'refund'
                user_id = self.actor['user_id']

                # Check invoice exists and within 7 days
                cursor.execute("SELECT * FROM invoices WHERE invoice_id = ?", (invoice_id,))
                inv = cursor.fetchone()
                if not inv:
                    return self._send_json({'error': 'Không tìm thấy hóa đơn!'}, 404)

                inv_date = datetime.datetime.strptime(inv['invoice_date'], '%Y-%m-%d %H:%M:%S')
                days_diff = (datetime.datetime.now() - inv_date).days
                if days_diff > 7:
                    return self._send_json({'error': f'Hóa đơn đã quá thời hạn 7 ngày cho phép đổi trả ({days_diff} ngày)!'}, 400)

                # Check if item exists in invoice
                cursor.execute("""
                SELECT * FROM invoice_details 
                WHERE invoice_id = ? AND variant_id = ?
                """, (invoice_id, variant_id))
                item = cursor.fetchone()
                if not item:
                    return self._send_json({'error': 'Sản phẩm này không nằm trong hóa đơn!'}, 400)

                if quantity > item['quantity']:
                    return self._send_json({'error': f'Số lượng đổi trả ({quantity}) lớn hơn số lượng trong hóa đơn ({item["quantity"]})!'}, 400)

                unit_price = item['unit_price']
                refund_amount = unit_price * quantity if return_type == 'refund' else 0

                return_id = f"DT{int(datetime.datetime.now().timestamp())%1000000:06d}"
                return_date = datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')

                cursor.execute("""
                INSERT INTO returns (return_id, invoice_id, variant_id, quantity, reason, return_type, return_date, user_id, refund_amount)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (return_id, invoice_id, variant_id, quantity, reason, return_type, return_date, user_id, refund_amount))

                # Restock the product variant
                cursor.execute("""
                UPDATE product_variants
                SET stock_quantity = stock_quantity + ?,
                    status = CASE WHEN stock_quantity + ? > 0 AND status = 'out_of_stock' THEN 'available' ELSE status END
                WHERE variant_id = ?
                """, (quantity, quantity, variant_id))

                # Update invoice status
                cursor.execute("UPDATE invoices SET status = 'has_return' WHERE invoice_id = ?", (invoice_id,))

                # If refund, adjust invoice total and member points
                if return_type == 'refund' and refund_amount > 0:
                    cursor.execute("""
                    UPDATE invoices 
                    SET total_amount = MAX(0, total_amount - ?) 
                    WHERE invoice_id = ?
                    """, (refund_amount, invoice_id))

                    if inv['customer_id'] and inv['customer_id'] != 'KH000':
                        sub_points = int(refund_amount // 10000)
                        cursor.execute("""
                        UPDATE customers 
                        SET points = MAX(0, points - ?) 
                        WHERE customer_id = ?
                        """, (sub_points, inv['customer_id']))

                conn.commit()
                return self._send_json({'success': True, 'return_id': return_id, 'refund_amount': refund_amount})

            # 10. Add User (Admin creates new staff)
            elif path == '/api/users':
                user_id = body.get('user_id') or f"NV{int(datetime.datetime.now().timestamp())%10000:04d}"
                username = body.get('username')
                password = body.get('password')
                if not isinstance(password,str) or not password.strip():
                    return self._send_json({'error':'Cần nhập mật khẩu.'},400)
                password = hash_password(password)
                username = (username or '').strip().lower()
                full_name = body.get('full_name')
                dob = body.get('dob')
                gender = body.get('gender', 'Nam')
                phone = body.get('phone')
                role = body.get('role', 'sales') # 'admin', 'sales', 'warehouse'

                if not username or not full_name or role not in ROLES or username in ('sales1','kho1'):
                    return self._send_json({'error': 'Kiểm tra tên đăng nhập, họ tên và vai trò. sales1 và kho1 là tên dành riêng.'}, 400)

                cursor.execute("SELECT user_id FROM users WHERE username = ?", (username,))
                if cursor.fetchone():
                    return self._send_json({'error': f'Tên đăng nhập "{username}" đã tồn tại!'}, 400)

                cursor.execute("""
                INSERT INTO users (user_id, username, password, full_name, dob, gender, phone, role, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
                """, (user_id, username, password, full_name, dob, gender, phone, role))
                conn.commit()
                return self._send_json({'success': True, 'user_id': user_id})

            # 11. Reset Password
            elif path == '/api/users/reset-password':
                user_id = body.get('user_id')
                new_password = body.get('new_password')
                if not isinstance(new_password,str) or not new_password.strip():
                    return self._send_json({'error':'Cần mật khẩu mới.'},400)
                new_password = hash_password(new_password)
                cursor.execute("UPDATE users SET password = ? WHERE user_id = ?", (new_password, user_id))
                conn.commit()
                invalidate(user_id)
                return self._send_json({'success': True, 'message': 'Đặt lại mật khẩu thành công!'})

            else:
                self._send_json({'error': 'Endpoint not found'}, 404)

        except Exception as e:
            self._send_json({'error': str(e)}, 500)
        finally:
            conn.close()

    @protected
    def do_PUT(self):
        parsed = urlparse(self.path)
        path = parsed.path
        body = self._read_body()

        conn = get_db()
        cursor = conn.cursor()

        try:
            # 1. Update Customer
            if path == '/api/customers':
                cust_id = body.get('customer_id')
                cursor.execute("""
                UPDATE customers
                SET full_name = ?, dob = ?, gender = ?, phone = ?, address = ?, status = ?
                WHERE customer_id = ?
                """, (body.get('full_name'), body.get('dob'), body.get('gender'), body.get('phone'), body.get('address'), body.get('status', 'active'), cust_id))
                conn.commit()
                return self._send_json({'success': True})

            # 2. Update Model
            elif path == '/api/models':
                model_id = body.get('model_id')
                cursor.execute("""
                UPDATE shirt_models
                SET name = ?, category_id = ?, brand = ?, material = ?, style = ?, 
                    import_price = ?, sale_price = ?, description = ?, image_url = ?, status = ?
                WHERE model_id = ?
                """, (body.get('name'), body.get('category_id'), body.get('brand'), body.get('material'), 
                      body.get('style'), float(body.get('import_price', 0)), float(body.get('sale_price', 0)),
                      body.get('description'), body.get('image_url'), body.get('status', 'active'), model_id))
                conn.commit()
                return self._send_json({'success': True})

            # 3. Update Category
            elif path == '/api/categories':
                cat_id = body.get('category_id')
                cursor.execute("""
                UPDATE categories SET name = ?, description = ? WHERE category_id = ?
                """, (body.get('name'), body.get('description'), cat_id))
                conn.commit()
                return self._send_json({'success': True})

            # 4. Update Variant
            elif path == '/api/variants':
                variant_id = body.get('variant_id')
                stock = int(body.get('stock_quantity', 0))
                status = body.get('status')
                if not status:
                    status = 'available' if stock > 0 else 'out_of_stock'
                cursor.execute("""
                UPDATE product_variants SET size = ?, color = ?, stock_quantity = ?, status = ?
                WHERE variant_id = ?
                """, (body.get('size'), body.get('color'), stock, status, variant_id))
                conn.commit()
                return self._send_json({'success': True})

            # 5. Update Supplier
            elif path == '/api/suppliers':
                sup_id = body.get('supplier_id')
                cursor.execute("""
                UPDATE suppliers SET name = ?, phone = ?, email = ?, address = ? WHERE supplier_id = ?
                """, (body.get('name'), body.get('phone'), body.get('email'), body.get('address'), sup_id))
                conn.commit()
                return self._send_json({'success': True})

            # 6. Update User / Lock account
            elif path == '/api/users':
                user_id = body.get('user_id')
                if body.get('role') not in ROLES or body.get('status','active') not in ('active','locked') or not body.get('full_name'):
                    return self._send_json({'error':'Thông tin nhân viên không hợp lệ.'},400)
                if user_id == self.actor['user_id'] and (body['role']!='admin' or body.get('status','active')!='active'):
                    return self._send_json({'error':'Không thể tự khóa hoặc hạ quyền.'},400)
                cursor.execute("""
                UPDATE users 
                SET full_name = ?, dob = ?, gender = ?, phone = ?, role = ?, status = ?
                WHERE user_id = ?
                """, (body.get('full_name'), body.get('dob'), body.get('gender'), body.get('phone'), body.get('role'), body.get('status', 'active'), user_id))
                conn.commit()
                invalidate(user_id)
                return self._send_json({'success': True})

            else:
                self._send_json({'error': 'Endpoint not found'}, 404)

        except Exception as e:
            self._send_json({'error': str(e)}, 500)
        finally:
            conn.close()

    @protected
    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = parsed.path
        query = parse_qs(parsed.query)

        conn = get_db()
        cursor = conn.cursor()

        try:
            # 1. Delete Customer
            # Rule: Khách hàng đã phát sinh hóa đơn chỉ được chuyển sang trạng thái ngừng hoạt động
            if path == '/api/customers':
                cust_id = query.get('id', [None])[0]
                if not cust_id:
                    return self._send_json({'error': 'Thiếu ID khách hàng'}, 400)
                
                cursor.execute("SELECT COUNT(*) FROM invoices WHERE customer_id = ?", (cust_id,))
                invoice_count = cursor.fetchone()[0]

                if invoice_count > 0:
                    cursor.execute("UPDATE customers SET status = 'inactive' WHERE customer_id = ?", (cust_id,))
                    conn.commit()
                    return self._send_json({
                        'success': True, 
                        'action': 'deactivated',
                        'message': 'Khách hàng đã phát sinh hóa đơn nên hệ thống đã tự động chuyển sang trạng thái "Ngừng hoạt động" để bảo tồn dữ liệu bán hàng.'
                    })
                else:
                    cursor.execute("DELETE FROM customers WHERE customer_id = ?", (cust_id,))
                    conn.commit()
                    return self._send_json({'success': True, 'action': 'deleted', 'message': 'Đã xóa thẻ thành viên thành công!'})

            # 2. Delete Category
            # Rule: Chỉ xóa được danh mục khi không còn mẫu áo nào thuộc danh mục đó
            elif path == '/api/categories':
                cat_id = query.get('id', [None])[0]
                cursor.execute("SELECT COUNT(*) FROM shirt_models WHERE category_id = ?", (cat_id,))
                count = cursor.fetchone()[0]
                if count > 0:
                    return self._send_json({
                        'error': f'Không thể xóa danh mục này vì còn {count} mẫu áo đang thuộc danh mục!'
                    }, 400)
                cursor.execute("DELETE FROM categories WHERE category_id = ?", (cat_id,))
                conn.commit()
                return self._send_json({'success': True, 'message': 'Đã xóa danh mục thành công!'})

            # 3. Delete Shirt Model
            # Rule: Mẫu áo đã phát sinh giao dịch không xóa hẳn mà chuyển sang "ngừng kinh doanh"
            elif path == '/api/models':
                model_id = query.get('id', [None])[0]
                cursor.execute("""
                SELECT 
                    (SELECT COUNT(*) FROM invoice_details d JOIN product_variants v ON d.variant_id = v.variant_id WHERE v.model_id = ?) +
                    (SELECT COUNT(*) FROM import_details d JOIN product_variants v ON d.variant_id = v.variant_id WHERE v.model_id = ?)
                """, (model_id, model_id))
                trans_count = cursor.fetchone()[0]

                if trans_count > 0:
                    cursor.execute("UPDATE shirt_models SET status = 'stopped' WHERE model_id = ?", (model_id,))
                    cursor.execute("UPDATE product_variants SET status = 'stopped' WHERE model_id = ?", (model_id,))
                    conn.commit()
                    return self._send_json({
                        'success': True,
                        'action': 'stopped',
                        'message': 'Mẫu áo đã phát sinh giao dịch nhập/bán nên hệ thống đã tự động chuyển sang "Ngừng kinh doanh".'
                    })
                else:
                    cursor.execute("DELETE FROM product_variants WHERE model_id = ?", (model_id,))
                    cursor.execute("DELETE FROM shirt_models WHERE model_id = ?", (model_id,))
                    conn.commit()
                    return self._send_json({'success': True, 'action': 'deleted', 'message': 'Đã xóa mẫu áo thành công!'})

            # 4. Delete User
            # Rule: Không xóa nếu nhân viên đã phát sinh giao dịch hóa đơn/nhập hàng -> chuyển sang locked
            elif path == '/api/users':
                user_id = query.get('id', [None])[0]
                if user_id == self.actor['user_id']:
                    return self._send_json({'error':'Không thể tự xóa tài khoản.'},400)
                cursor.execute("""
                SELECT
                    (SELECT COUNT(*) FROM returns WHERE user_id = ?) +
                    (SELECT COUNT(*) FROM invoices WHERE user_id = ?) +
                    (SELECT COUNT(*) FROM import_receipts WHERE user_id = ?)
                """, (user_id, user_id, user_id))
                trans_count = cursor.fetchone()[0]

                if trans_count > 0:
                    cursor.execute("UPDATE users SET status = 'locked' WHERE user_id = ?", (user_id,))
                    conn.commit()
                    invalidate(user_id)
                    return self._send_json({
                        'success': True,
                        'action': 'locked',
                        'message': 'Nhân viên đã tạo hóa đơn/phiếu nhập nên hệ thống đã tự động khóa tài khoản để bảo toàn dữ liệu.'
                    })
                else:
                    cursor.execute("DELETE FROM users WHERE user_id = ?", (user_id,))
                    conn.commit()
                    invalidate(user_id)
                    return self._send_json({'success': True, 'action': 'deleted', 'message': 'Đã xóa nhân viên khỏi hệ thống!'})

            # 5. Delete Supplier
            elif path == '/api/suppliers':
                sup_id = query.get('id', [None])[0]
                cursor.execute("SELECT COUNT(*) FROM import_receipts WHERE supplier_id = ?", (sup_id,))
                cnt = cursor.fetchone()[0]
                if cnt > 0:
                    return self._send_json({'error': f'Nhà cung cấp đã có {cnt} phiếu nhập hàng, không thể xóa!'}, 400)
                cursor.execute("DELETE FROM suppliers WHERE supplier_id = ?", (sup_id,))
                conn.commit()
                return self._send_json({'success': True, 'message': 'Đã xóa nhà cung cấp thành công!'})

            else:
                self._send_json({'error': 'Endpoint not found'}, 404)

        except Exception as e:
            self._send_json({'error': str(e)}, 500)
        finally:
            conn.close()

def run_server(port=8080):
    import sys
    if hasattr(sys.stdout, 'reconfigure'):
        try:
            sys.stdout.reconfigure(encoding='utf-8')
        except Exception:
            pass
    init_db()
    if not os.path.exists(PUBLIC_DIR):
        os.makedirs(PUBLIC_DIR)
    
    server_address = ('127.0.0.1', port)
    ThreadingHTTPServer.allow_reuse_address = True
    httpd = ThreadingHTTPServer(server_address, RequestHandler)
    if os.getenv("OPEN_BROWSER") == "1":
        import webbrowser
        webbrowser.open(f"http://localhost:{port}")
    print("============================================================")
    print(f" CUA HANG AO THOI TRANG - HE THONG QUAN LY AO THOI TRANG")
    print(f" Server dang chay tai: http://localhost:{port}")
    print(f" Nhan Ctrl+C de dung server.")
    print("============================================================")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nDang dung server...")
        httpd.server_close()

if __name__ == '__main__':
    run_server(8080)
