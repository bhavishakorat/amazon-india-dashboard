from pathlib import Path
import pandas as pd
from flask import Flask, Response, jsonify, render_template, request

BASE = Path(__file__).parent
app = Flask(__name__)
FILTERS = {"year": "Year", "month": "Month", "category": "Category", "payment": "Payment_Method",
           "fulfillment": "Fulfillment", "state": "Ship_State"}
TEXT = ["Order_ID", "Category", "Product", "Payment_Method", "Fulfillment", "Order_Status", "Ship_State"]
NUMS = ["Quantity", "Unit_Price_INR", "Discount_Pct", "Total_Sales_INR", "Profit_INR"]
PAGES = {"/": ("overview", "Overview"), "/products": ("products", "Product Performance"),
         "/orders": ("orders", "Order Analysis"), "/geography": ("geography", "Payment & Geography")}

def load():
    d = pd.read_excel(BASE / "Amazon_Sales_Data_India.xlsx")
    missing = set(TEXT + NUMS + ["Order_Date"]) - set(d.columns)
    if missing:
        raise ValueError(f"Missing columns: {missing}")
    d = d.drop_duplicates()
    for c in TEXT:
        d[c] = d[c].astype("string").str.strip()
    for c in NUMS:
        d[c] = pd.to_numeric(d[c], errors="coerce")
    d["Order_Date"] = pd.to_datetime(d["Order_Date"], errors="coerce")
    bad = d[TEXT + NUMS + ["Order_Date"]].isna().any(axis=1)
    if bad.any():  # stop rather than silently drop records
        raise ValueError(f"{bad.sum()} rows have missing or invalid values")
    d["Year"], d["Month"] = d.Order_Date.dt.year, d.Order_Date.dt.month
    (BASE / "exports").mkdir(exist_ok=True)
    d.to_csv(BASE / "exports" / "cleaned_data.csv", index=False)
    return d

try:
    DATA, LOAD_ERROR = load(), None
except Exception as e:
    DATA, LOAD_ERROR = None, f"Could not load the Excel file: {e}"

def filtered():
    if DATA is None:
        raise RuntimeError(LOAD_ERROR)
    d = DATA
    for key, col in FILTERS.items():
        v = request.args.get(key)
        if v:
            d = d[d[col].astype(str) == v]
    return d

def pct(a, b):
    return round(a / b * 100, 2) if b else 0

def group(d, col):
    g = d.groupby(col).agg(sales=("Total_Sales_INR", "sum"), profit=("Profit_INR", "sum"),
                           units=("Quantity", "sum"), orders=("Order_ID", "nunique"))
    return g.round(2).sort_values("sales", ascending=False).reset_index().rename(columns={col: "name"}).to_dict("records")

def summary(d):
    s, p, n = float(d.Total_Sales_INR.sum()), float(d.Profit_INR.sum()), d.Order_ID.nunique()
    return {"total_sales": round(s, 2), "total_profit": round(p, 2), "total_orders": n,
            "units_sold": int(d.Quantity.sum()), "average_order_value": round(s / n, 2) if n else 0,
            "profit_margin": pct(p, s)}

def monthly(d):
    g = d.groupby(["Year", "Month"])[["Total_Sales_INR", "Profit_INR"]].sum().round(2)
    return [{"year": int(y), "month": int(m), "sales": r.Total_Sales_INR, "profit": r.Profit_INR}
            for (y, m), r in g.iterrows()]

def orders(d):
    n = d.Order_ID.nunique()
    out = {s.lower(): d[d.Order_Status == s].Order_ID.nunique()
           for s in ["Delivered", "Shipped", "Returned", "Cancelled"]}
    out["return_rate"], out["cancellation_rate"] = pct(out["returned"], n), pct(out["cancelled"], n)
    out["categories"] = [{"name": c, "returns": int((g.Order_Status == "Returned").sum()),
                          "cancellations": int((g.Order_Status == "Cancelled").sum()), "orders": len(g)}
                         for c, g in d.groupby("Category")]
    return out

def insights(d):
    if d.empty:
        return []
    out = []
    def top(col, key, label, meaning):
        r = max(group(d, col), key=lambda x: x[key])
        out.append([label, f"{r['name']} (₹{r[key]:,.0f})", meaning])
    top("Category", "sales", "Highest-selling category", "Protect its stock availability.")
    top("Category", "profit", "Most profitable category", "A priority for promotion budget.")
    top("Product", "sales", "Highest-selling product", "Running out of it would hurt sales most.")
    for key in ["sales", "profit"]:
        r = max(monthly(d), key=lambda x: x[key])
        out.append([f"Best month for {key}", f"{r['month']:02d}/{r['year']} (₹{r[key]:,.0f})", "Check what drove it before planning stock."])
    top("Payment_Method", "sales", "Top payment method by sales", "Keep this checkout route reliable.")
    top("Fulfillment", "profit", "Top fulfilment method by profit", "Largest total profit, not necessarily the best margin.")
    top("Ship_State", "sales", "Top state by sales", "A key market for delivery capacity.")
    o = orders(d)
    out.append(["Return rate", f"{o['return_rate']}%", "Review return reasons (not in this data)."])
    out.append(["Cancellation rate", f"{o['cancellation_rate']}%", "Investigate why orders are cancelled."])
    return out

APIS = {
    "dashboard/summary": summary,
    "dashboard/monthly-trends": monthly,
    "dashboard/insights": insights,
    "products/performance": lambda d: {"categories": group(d, "Category"), "top_products": group(d, "Product")[:10], "products": group(d, "Product")},
    "orders/performance": orders,
    "geography/performance": lambda d: group(d, "Ship_State"),
    "payment/performance": lambda d: group(d, "Payment_Method"),
    "fulfillment/performance": lambda d: group(d, "Fulfillment"),
}

@app.route("/api/<path:name>")
def api(name):
    if name not in APIS:
        return jsonify(error="Unknown endpoint"), 404
    try:
        return jsonify(APIS[name](filtered()))
    except Exception as e:
        return jsonify(error=str(e)), 500

@app.route("/api/options")
def options():
    if DATA is None:
        return jsonify(error=LOAD_ERROR), 500
    return jsonify({k: sorted(DATA[c].unique().tolist()) for k, c in FILTERS.items()})

@app.route("/export/<kind>")
def export(kind):
    d = filtered()
    out = pd.DataFrame([summary(d)]) if kind == "summary" else d
    return Response(out.to_csv(index=False), mimetype="text/csv",
                    headers={"Content-Disposition": f"attachment; filename={'summary' if kind == 'summary' else 'orders'}.csv"})

def page():
    key, title = PAGES[request.path]
    return render_template("index.html", page=key, title=title, pages=PAGES)

for url, (key, _) in PAGES.items():
    app.add_url_rule(url, key, page)

if __name__ == "__main__":
    app.run(debug=False)
