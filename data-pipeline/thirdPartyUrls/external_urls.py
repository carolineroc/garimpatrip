"""Endereços de APIs de terceiros usados pelo robô (R6b).

Mesmos nomes do src/lib/externalUrls.ts do site, para achar e trocar num lugar só.
Os parâmetros de cada chamada continuam no código. Nada aqui é segredo:
o TRAVELPAYOUTS_TOKEN continua só nos Secrets do GitHub.
"""

# AwesomeAPI: cotações em reais (ex.: .../last/USD-BRL)
AWESOMEAPI_LAST_URL = "https://economia.awesomeapi.com.br/last/"

# ExchangeRate-API: cotações de reserva (ex.: .../latest/USD)
EXCHANGE_RATE_API_LATEST_URL = "https://open.er-api.com/v6/latest/"

# BrasilAPI: feriados nacionais (ex.: .../feriados/v1/2027)
BRASILAPI_FERIADOS_URL = "https://brasilapi.com.br/api/feriados/v1/"

# Travelpayouts: preços de voos por data
TRAVELPAYOUTS_PRICES_FOR_DATES_URL = "https://api.travelpayouts.com/aviasales/v3/prices_for_dates"
