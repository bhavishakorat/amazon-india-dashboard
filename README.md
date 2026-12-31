# Amazon India Dashboard
## Run
1. Install Python 3.10+ (on Windows tick "Add to PATH").
2. Unzip, open a terminal inside the `Amazon_India_Dashboard` folder.
3. `pip install -r requirements.txt`
4. `python app.py`, then open http://127.0.0.1:5000 (internet needed for charts and font).

## Files
app.py (backend), templates/index.html (all 4 pages), static/css/style.css, static/js/dashboard.js,
exports/cleaned_data.csv (written on start).

## API (all accept year, month, category, payment, fulfillment, state)
GET /api/dashboard/summary, monthly-trends, insights
GET /api/products/performance, /api/orders/performance, /api/geography/performance
GET /api/payment/performance, /api/fulfillment/performance, /api/options
GET /export/data, /export/summary

## Data audit
10,000 rows, 13 columns; no missing values, duplicate rows or duplicate Order_IDs. 1 Jan 2024 to 30 Aug 2026.
Discount_Pct is a fraction (0.25 = 25%). No records removed; original file unchanged.

## Troubleshooting
- "python not found": try `py app.py` or `python3 app.py`.
- "No module named flask": repeat step 3 with `python -m pip`.
- Port 5000 busy: change to `app.run(port=5001)`.
- Blank charts: check the internet connection.
