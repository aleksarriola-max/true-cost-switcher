# True-Cost Switcher

Educational tool. Not investment advice. Tax figures are estimates, not tax advice. Talk to a tax professional.

Prices the real cost of switching between two holdings (crypto, tokenized fund, ETF, mutual fund) and returns a rule-based payback verdict. It never says what to buy or sell.

## Status

Phase 1 (verdict engine) is complete. Spec: True-Cost Switcher Spec v2.

- `src/engine`: pure TypeScript, decimal math, no floats. Inputs in, verdict object and receipt lines out.
- `test`: test vectors 1 to 10 from the spec (to the cent) and invariants 1 to 5 as property tests.

```
npm install
npm test
```

## Model

C = C_exit + C_entry + T, S = (f_X - f_Y) x V_Y, payback t* = C / S, N(H) = S x H - C.
Classes: PAYS_BACK, NOT_WITHIN_HORIZON, NEVER, DEPENDS, INCOMPLETE. Flags never change the class.
