# Offline invoice extraction benchmark

Run `node scripts/benchmark-invoices.mjs "C:\private\cases.json"` or pass `-` for UTF-8 JSON on stdin. The script compares **already extracted** records. It does not call an AI provider, read environment files, access a database or save results.

Use a private file outside the repository. Assign an opaque case ID and consistently replace identifying values on both sides, preserving differences (including incorrect or missing predictions). Never include originals, names, credentials, images, raw text or full provider responses. This synthetic example illustrates the format; one case cannot pass release:

```json
[
  {
    "id": "case-001",
    "expected": {
      "invoice_number": "INV-001", "invoice_date": "2026-06-15",
      "seller_gstin": "SELLER-A", "buyer_gstin": "BUYER-B",
      "subtotal": 100, "total_cgst": 9, "total_sgst": 9, "total_igst": 0,
      "total_tax": 18, "grand_total": 118
    },
    "actual": {
      "invoice_number": "INV-001", "invoice_date": "2026-06-15",
      "seller_gstin": "SELLER-A", "buyer_gstin": "BUYER-B",
      "subtotal": 100, "total_cgst": 9, "total_sgst": 9, "total_igst": 0,
      "total_tax": 18, "grand_total": 118
    }
  }
]
```

- Use independently reviewed labels for registered-seller invoices. Include every shown `expected` field. Use a real calendar date (`YYYY-MM-DD`), nonblank string identifiers, `null` for an absent buyer GSTIN and JSON numbers in rupees (at most two decimal places, zero for no applicable tax).
- Project Go2GST's extraction into the same flat fields: `seller.gstin` → `seller_gstin`, `buyer.gstin` → `buyer_gstin`, and the six fields under `totals` → their bare names. `subtotal` is the pre-tax value. Do not fill missing predictions from labels; use `{}` for a failed extraction. Unknown keys are rejected.
- IDs and seller GSTIN + invoice number + Indian financial year (April–March) must each be unique. Keep pseudonyms stable so duplicates remain detectable.

## Release gate

Use a frozen, representative holdout of **at least 300 distinct invoices** across vendors, layouts and intra/interstate taxes. Rerun on the same cases after extraction changes, replacing only `actual`. Synthetic tests verify the scorer, not real-world accuracy.

Each field needs **at least 95%** matches. Identifiers ignore surrounding whitespace and case, but retain punctuation and leading zeros. Amounts must match to the paise. Missing, null or wrong-type predictions miss, except a missing or null buyer GSTIN matches expected `null`. The JSON report gives `matched`, `total` and `accuracy` (0–1) per field and for fully correct invoices. Only field rates and sample size gate release; `regressions` lists fields below the fixed floor, not changes from a prior run.

- `0`: passed.
- `1`: below the sample minimum or a field threshold. Metrics are still reported.
- `2`: bad arguments, unreadable or invalid JSON, invalid labels or duplicate cases.

Run just the synthetic CLI tests with `node --test tests/test-benchmark.mjs`.
