import argparse
import sys
import logging
from config.settings import get_settings
from core.blockchain import BlockchainClient
from agents.allowance_monitor import AllowanceMonitorAgent
from agents.ai_analyzer import AIAnalyzer
from agents.wallet_scanner import scan_wallet

logger = logging.getLogger(__name__)

def main():
    """
    Main Entry Point for the Security Monitor Framework
    """
    settings = get_settings()
    
    # CLI Argument Parsing
    parser = argparse.ArgumentParser(description="Blockchain Security Monitor")
    parser.add_argument("--owner", type=str, help="Wallet address to check", required=True)
    parser.add_argument("--spender", type=str, help="Spender contract address to check (omit when using --scan)")
    parser.add_argument("--scan", action="store_true", help="Check the wallet against every token and spender in docs/registry.json")
    parser.add_argument("--token", type=str, help="Token contract address (Optional, uses default from config)", default=settings.TARGET_TOKEN_ADDRESS)
    
    args = parser.parse_args()
    if not args.scan and not args.spender:
        parser.error("give --spender, or use --scan to check the whole wallet")

    logger.info("Initializing Security Monitor Framework...")
    
    try:
        # 1. Initialize Blockchain Connection
        client = BlockchainClient()
        
        if args.scan:
            findings = scan_wallet(client, args.owner)
            print(f"\nOpen permissions for {args.owner}: {len(findings)}")
            for f in findings:
                amount = "unlimited" if "Unlimited" in f["risk_level"] else f"{f['allowance']:,.4f}"
                print(f"  {f['risk_level']:<34} {f['token']:<6} -> {f['spender']:<20} "
                      f"allowed {amount}, balance {f['balance']:,.4f}")
            return

        # 2. Initialize Agent
        monitor = AllowanceMonitorAgent(client, args.token)
        
        # 3. Execute Check
        logger.info(f"Checking allowance for Owner: {args.owner} -> Spender: {args.spender}")
        result = monitor.check_allowance(args.owner, args.spender)
        
        if "error" in result:
            logger.error(f"Check Failed: {result['error']}")
            sys.exit(1)

        # 4. AI Risk Analysis (Optional)
        ai_analyzer = AIAnalyzer()
        ai_feedback = ai_analyzer.analyze_risk(result)
        
        # 5. Output Results
        print("\n" + "="*50)
        print(f"SECURITY SCAN REPORT: {result['token']}")
        print("="*50)
        print(f"Owner:   {result['owner']}")
        print(f"Spender: {result['spender']}")
        print(f"Balance: {result['owner_balance']:,.2f} {result['token']}")
        allowed = "Unlimited" if "Unlimited" in result['risk_level'] else f"{result['allowance_formatted']:,.2f}"
        print(f"Allowance: {allowed} {result['token']}")
        print(f"Risk Level: {result['risk_level']}")
        
        if ai_feedback:
            print("-" * 50)
            print("AI SECURITY ADVISOR")
            print("-" * 50)
            print(ai_feedback)
            
        print("="*50 + "\n")

    except Exception as e:
        logger.critical(f"Critical System Failure: {str(e)}")
        sys.exit(1)

if __name__ == "__main__":
    main()
