import { describe, expect, it } from "vitest";
import { channelFor, cleanDetails, cleanPath, deviceType, isBot, isClientEvent } from "@/lib/events/shared";

describe("R5: eventos", () => {
  it("só aceita os eventos do navegador previstos", () => {
    expect(isClientEvent("page_view")).toBe(true);
    expect(isClientEvent("package_item_added")).toBe(true);
    expect(isClientEvent("signup")).toBe(false);
    expect(isClientEvent("affiliate_click")).toBe(false);
  });

  it("reconhece o canal de origem", () => {
    expect(channelFor({ referrer: "https://www.google.com.br/", host: "garimpatrip.com" })?.channel).toBe("google");
    expect(channelFor({ referrer: "https://l.instagram.com/?u=x", host: "garimpatrip.com" })?.channel).toBe("instagram");
    expect(channelFor({ referrer: null, host: "garimpatrip.com" })?.channel).toBe("direto");
    expect(channelFor({ referrer: "https://blog.qualquer.com/post", host: "garimpatrip.com" })?.channel).toBe("outro site");
    expect(channelFor({ referrer: "https://google.com", utmSource: "IG", host: "garimpatrip.com" })?.channel).toBe("instagram");
    expect(channelFor({ referrer: null, utmSource: "newsletter_maio", host: "x" })?.channel).toBe("newsletter_maio");
  });

  it("não troca o canal ao navegar dentro do site ou voltar do login", () => {
    expect(channelFor({ referrer: "https://garimpatrip.com/discover", host: "garimpatrip.com" })).toBeNull();
    expect(channelFor({ referrer: "https://accounts.google.com/", host: "garimpatrip.com" })).toBeNull();
  });

  it("identifica aparelho e robôs", () => {
    expect(deviceType("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile")).toBe("mobile");
    expect(deviceType("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)")).toBe("tablet");
    expect(deviceType("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("desktop");
    expect(isBot("Googlebot/2.1")).toBe(true);
    expect(isBot("")).toBe(true);
    expect(isBot("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130")).toBe(false);
  });

  it("limpa caminho e detalhes", () => {
    expect(cleanPath("/package?trip=123")).toBe("/package");
    expect(cleanPath("https://outro.site")).toBe("/");
    expect(cleanDetails({ source: "descobrir", count: 2, category_id: 4, email: "x@y.com" })).toEqual({
      source: "descobrir", count: 2, category_id: 4,
    });
    expect(cleanDetails({ source: "<script>", count: -1 })).toEqual({});
  });
});
