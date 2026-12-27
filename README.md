# Security Monitor

**Live site: https://theparthi.github.io/Security_monitor/**

Shows which apps still have permission to spend an Ethereum wallet's tokens, and how risky each permission is. The site reads live data from the blockchain.

- **Check** any address. No wallet is needed.
- **Cancel** a permission with your own wallet. The site only ever asks for `approve(app, 0)`, which removes a permission and cannot move tokens. Your wallet shows the request, and the network charges a fee.
- **Watch** wallets. New, raised and closed permissions are listed. Checks run when you open the page and every 5 minutes while it is open.
- **Download** the results for a spreadsheet.

Cancelling was tested with a simulated wallet, not with a real one or a real transaction. Watched wallets are saved in your browser only.

## How a permission is rated

| Rating | Meaning |
|---|---|
| High | Unlimited, or covers the full balance |
| Medium | Open, but the balance is zero, so the next deposit is exposed |
| Low | Covers part of the balance |

A high rating describes the size of the permission, not a fault in the app. The scan covers the 12 tokens and 12 apps in `docs/registry.json`, on Ethereum mainnet only, so a clean result is not proof that a wallet is safe.

## Run it from the command line

```bash
pip install -r requirements.txt
cp .env.example .env

python main.py --owner <WALLET> --scan                # every listed token and app
python main.py --owner <WALLET> --spender <CONTRACT>  # one permission
python -m unittest tests.test_logic
```

To get a written explanation with the single check, set `ENABLE_AI_ANALYSIS=True` and an `LLM_API_KEY` in `.env` (any OpenAI-compatible service).

## Files

- `agents/allowance_monitor.py`: checks one permission and holds the risk rules
- `agents/wallet_scanner.py`: checks a whole wallet in one call
- `agents/ai_analyzer.py`: optional written explanation
- `core/blockchain.py`: connection to the Ethereum node
- `docs/`: the website

## Not built yet

- Other networks, such as Arbitrum and Base
- Alerts while the page is closed

Built by Parthiban Gunasekaran. MIT licence.
