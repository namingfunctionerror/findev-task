import { imbalanceTone, ImbalancePipe, PricePipe, VolumePipe, withPeriod } from './formatting';

describe('PricePipe', () => {
  const price = new PricePipe();

  it('[UI-01] formats integer cents as dollars with thousands separators and two decimals', () => {
    expect(price.transform(128455)).toBe('$1,284.55');
    expect(price.transform(10200)).toBe('$102.00');
    expect(price.transform(4)).toBe('$0.04');
  });

  it('[UI-02] rounds fractional cents only for display', () => {
    expect(price.transform(10150)).toBe('$101.50');
    expect(price.transform(10149.5)).toBe('$101.50');
    expect(price.transform(10149.4)).toBe('$101.49');
  });

  it('[UI-26] rounds half a cent up whatever the float error of the dollar value', () => {
    expect(price.transform(100.5)).toBe('$1.01');
    expect(price.transform(1000.5)).toBe('$10.01');
  });

  it('[UI-03] shows an em dash for an unavailable price', () => {
    expect(price.transform(null)).toBe('—');
  });
});

describe('VolumePipe', () => {
  it('[UI-04] formats volume as a grouped integer and zero as 0', () => {
    const volume = new VolumePipe();

    expect(volume.transform(10206)).toBe('10,206');
    expect(volume.transform(0)).toBe('0');
  });
});

describe('ImbalancePipe', () => {
  const imbalance = new ImbalancePipe();

  it('[UI-05] shows imbalance with a sign, a real minus and two decimals', () => {
    expect(imbalance.transform(0.2)).toBe('+0.20');
    expect(imbalance.transform(-0.63)).toBe('−0.63');
    expect(imbalance.transform(1)).toBe('+1.00');
    expect(imbalance.transform(-1)).toBe('−1.00');
    expect(imbalance.transform(0)).toBe('0.00');
  });

  it('[UI-06] shows an imbalance that rounds to zero as 0.00 without a sign', () => {
    expect(imbalance.transform(0.004)).toBe('0.00');
    expect(imbalance.transform(-0.004)).toBe('0.00');
  });

  it('[UI-07] shows an em dash for an unavailable imbalance', () => {
    expect(imbalance.transform(null)).toBe('—');
  });
});

describe('imbalanceTone', () => {
  it('[UI-08] picks the tone from the value as displayed, so color and sign agree', () => {
    expect(imbalanceTone(0.2)).toBe('positive');
    expect(imbalanceTone(-0.63)).toBe('negative');
    expect(imbalanceTone(0)).toBe('zero');
    expect(imbalanceTone(0.004)).toBe('zero');
    expect(imbalanceTone(-0.004)).toBe('zero');
    expect(imbalanceTone(null)).toBe('unavailable');
  });
});

describe('withPeriod', () => {
  it('[UI-50] ends a message with a period unless it already ends a sentence', () => {
    expect(withPeriod('Wasm trap')).toBe('Wasm trap.');
    expect(withPeriod('Wasm trap.')).toBe('Wasm trap.');
    expect(withPeriod('Failed!')).toBe('Failed!');
    expect(withPeriod('Why?')).toBe('Why?');
  });
});
