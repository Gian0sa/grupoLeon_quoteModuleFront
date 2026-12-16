import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNetUnitPercentage,
  computeProductPriceModalMetrics,
  formatUiDecimal2,
  resolveLiveSapPromo,
  resolveNetAmount,
  roundSapNetUnitPrice,
} from '../src/features/quotes/utils/discountBreakdown.js';
import { computeQuoteLinePricing } from '../src/shared/utils/quoteCalculator.js';

test('Paridad SAP real (OITM sin campo ficticio): PRECIO_LISTA=2.79 y U_US_PROMO=1.50 muestran 54.48% y 11.11% extra igual que SAP B1', () => {
  assert.equal(roundSapNetUnitPrice(1.50 / 1.18), 1.27);

  // Payload REAL exacto que llega desde SAP OITM /priceList (sin costoSinIgv inventado)
  const productFromSap = {
    ITEM_CODE: '301102003001',
    SIGLA: 'DL-3001',
    PRECIO_LISTA: 2.79,
    PRECIO_LISTA_CON_IGV: 3.29,
    DESCUENTO_PCT: 43.37,
    U_US_PROMO: 1.50,
    _promoChecked: true,
  };

  const promo = resolveLiveSapPromo(productFromSap);
  assert.ok(promo);
  assert.equal(formatUiDecimal2(promo.totalDiscountPct), '54.48');
  assert.equal(formatUiDecimal2(promo.discountPct), '11.11');
  assert.equal(promo.promoPriceConIGV, 1.50);

  // Incluso si promotionsMap trae discountPct calculado sobre 43.3% (11.18%), al empatar con el item (43.37%) debe dar 11.11%
  const promoWithMap = resolveLiveSapPromo(productFromSap, {
    '301102003001': {
      promoPriceConIGV: 1.50,
      U_US_PROMO: 1.50,
      totalDiscountPct: 54.480287,
      discountPct: 11.180287,
    },
  });
  assert.equal(formatUiDecimal2(promoWithMap.totalDiscountPct), '54.48');
  assert.equal(formatUiDecimal2(promoWithMap.discountPct), '11.11');

  const metrics = computeProductPriceModalMetrics(productFromSap, promo);
  assert.equal(metrics.displayPromoDiscountPct, '54.48');
  assert.equal(metrics.displayBaseDiscountPct, '43.37');
  assert.equal(formatUiDecimal2(metrics.precioListaConIgv), '3.29');
  assert.equal(formatUiDecimal2(metrics.promoPriceConIgv), '1.50');

  // En cotización con cantidad = 100: % total = 54.48% igual que SAP, y total con IGV = $150.00 exacto
  const line = computeQuoteLinePricing({
    code: '301102003001',
    price: 2.79,
    unitPrice: 2.79,
    sapDiscount: 43.37,
    discount: 43.37,
    U_US_PROMO: 1.50,
    promoPriceConIGV: 1.50,
    quantity: 100,
    stock: 8288,
    stockChecked: true,
  });
  assert.equal(line.discountPercent, 54.48);
  assert.equal(line.unitPriceConIGV, 1.50);
  assert.equal(line.lineTotalConIGV, 150.00);
});

test('Si solo existen montos con IGV, divide entre 1.18 antes de calcular y mantiene precisión en memoria', () => {
  const netFromGross = resolveNetAmount({ gross: 3.2922 });
  assert.ok(Math.abs(netFromGross - 2.79) < 1e-6);

  const pct = computeNetUnitPercentage({
    precioConIgv: 3.2922,
    costoConIgv: 1.4986,
  });
  assert.equal(pct, 54.480287);
  assert.equal(formatUiDecimal2(pct), '54.48');
});
