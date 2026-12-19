// R7b: regras das subidas e descidas a pé.
import { describe, expect, it } from "vitest";
import {
  buildWalkResult, daySummary, levelLabel, maxGrades, segmentKey, skipReason, walkLevel, walkSummary,
} from "@/lib/walking";

// Linha reta para o norte: cada 0,0009° de latitude ≈ 100 m
const line = (alts: number[]): [number, number, number][] => alts.map((a, i) => [-43.2, -22.9 + i * 0.0009, a]);

describe("trechos", () => {
  it("a chave arredonda para 4 casas", () => {
    expect(segmentKey({ lat: -22.912345, lon: -43.198765 }, { lat: -22.9, lon: -43.2 })).toBe("-22.9123,-43.1988|-22.9,-43.2");
  });
  it("pula parada repetida, barco e trecho acima de 5 km", () => {
    const a = { lat: -22.9, lon: -43.2 };
    expect(skipReason(a, a, false)).toBe("same");
    expect(skipReason(a, { lat: -22.91, lon: -43.2 }, true)).toBe("boat");
    expect(skipReason(a, { lat: -22.96, lon: -43.2 }, false)).toBe("far"); // ~6,7 km
    expect(skipReason(a, { lat: -22.93, lon: -43.2 }, false)).toBeNull(); // ~3,3 km
  });
});

describe("inclinação", () => {
  it("rua plana não tem ladeira", () => {
    const g = maxGrades(line([10, 10, 11, 10, 10])); // 1 m em 100 m = 1%
    expect(g).toEqual({ up: 1, down: 1 });
    expect(walkLevel(1, g.up, g.down)).toBe("plano");
  });
  it("acha a subida e a descida mais fortes", () => {
    const g = maxGrades(line([0, 0, 12, 12, 4, 4]));
    expect(g.up).toBeGreaterThanOrEqual(11);
    expect(g.up).toBeLessThanOrEqual(13);
    expect(g.down).toBeGreaterThanOrEqual(7);
    expect(g.down).toBeLessThanOrEqual(9);
  });
  it("níveis: plano, moderado e forte", () => {
    expect(walkLevel(10, 3, 2)).toBe("plano");
    expect(walkLevel(35, 3, 2)).toBe("moderado");
    expect(walkLevel(10, 6, 0)).toBe("moderado");
    expect(walkLevel(10, 2, 11)).toBe("forte");
    expect(walkLevel(90, 4, 4)).toBe("forte");
  });
  it("o título segue o sentido da inclinação mais forte", () => {
    expect(levelLabel({ level: "forte", maxUpPct: 4, maxDownPct: 12 })).toBe("Descida forte");
    expect(levelLabel({ level: "moderado", maxUpPct: 6, maxDownPct: 1 })).toBe("Subida moderada");
    expect(levelLabel({ level: "plano", maxUpPct: 1, maxDownPct: 1 })).toBe("Caminho plano");
  });
});

describe("textos", () => {
  it("monta a etiqueta e o resumo do dia", () => {
    const r = buildWalkResult("k", { distance: 900, duration: 720 }, 35, 10, line([0, 0, 12, 12]));
    expect(r.level).toBe("forte");
    expect(walkSummary(r)).toBe("Subida forte · 12 min a pé · sobe 35 m, desce 10 m · trecho mais inclinado: 12%");
    const plano = buildWalkResult("p", { distance: 300, duration: 240 }, 1, 1, line([5, 5, 5]));
    expect(daySummary([r, plano, plano])).toBe("2 trechos planos, 1 com inclinação forte");
  });
});
