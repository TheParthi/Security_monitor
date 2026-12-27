"""Check one wallet against every token and spender in docs/registry.json.

Uses Multicall3, so the whole scan is a single read-only call.
"""
import json
from pathlib import Path
from typing import Any, Dict, List

from web3 import Web3

from agents.allowance_monitor import ERC20_ABI, classify_risk

REGISTRY = Path(__file__).resolve().parent.parent / "docs" / "registry.json"

MULTICALL_ABI = [{
    "name": "aggregate3", "type": "function", "stateMutability": "payable",
    "inputs": [{"name": "calls", "type": "tuple[]", "components": [
        {"name": "target", "type": "address"},
        {"name": "allowFailure", "type": "bool"},
        {"name": "callData", "type": "bytes"}]}],
    "outputs": [{"name": "returnData", "type": "tuple[]", "components": [
        {"name": "success", "type": "bool"},
        {"name": "returnData", "type": "bytes"}]}],
}]

RISK_ORDER = {"HIGH": 0, "MEDIUM": 1, "LOW": 2}


def _uint(result) -> int:
    success, data = result
    if not success or len(data) < 32:
        raise ValueError("A token contract did not answer; scan is incomplete")
    return int.from_bytes(data[:32], "big")


def scan_wallet(client, owner: str) -> List[Dict[str, Any]]:
    registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    owner = Web3.to_checksum_address(owner)
    tokens, spenders = registry["tokens"], registry["spenders"]

    calls = []
    for token in tokens:
        contract = client.get_contract(token["address"], ERC20_ABI)
        address = contract.address
        calls.append((address, True, contract.encode_abi("balanceOf", args=[owner])))
        for spender in spenders:
            args = [owner, Web3.to_checksum_address(spender["address"])]
            calls.append((address, True, contract.encode_abi("allowance", args=args)))

    multicall = client.get_contract(registry["multicall"], MULTICALL_ABI)
    results = iter(multicall.functions.aggregate3(calls).call())

    findings = []
    for token in tokens:
        unit = 10 ** token["decimals"]
        balance = _uint(next(results))
        for spender in spenders:
            allowance = _uint(next(results))
            if allowance == 0:
                continue
            findings.append({
                "token": token["symbol"], "spender": spender["name"],
                "allowance": allowance / unit, "balance": balance / unit,
                "risk_level": classify_risk(allowance, balance),
            })
    findings.sort(key=lambda f: (RISK_ORDER[f["risk_level"].split()[0]], -f["balance"]))
    return findings
