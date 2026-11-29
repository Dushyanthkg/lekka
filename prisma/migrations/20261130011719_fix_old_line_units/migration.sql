-- Data fix: bill lines saved before units existed got the column default 'PCS'.
-- Those lines were always billed in the product's base unit (factor 1), and a product's
-- base unit can't change once it has stock, so the product's unit is the right label.
UPDATE "InvoiceItem" ii
SET    "unit" = p."unit"
FROM   "Product" p
WHERE  ii."productId" = p."id"
  AND  ii."unitFactor" = 1
  AND  ii."unit" <> p."unit";
