// Login page
import ConnectWallet from "../components/ConnectWallet";
import Notice from "../components/Notice";
import { contractInfo } from "../services/blockchain";


export default function Login({ onLogin }) {
  return (
    <main className="login">
      <section className="login-hero">
        <span className="brand-mark brand-mark-lg" aria-hidden="true">⬢</span>
        <h1>Secure IPFS Storage</h1>
        <p className="lead">
          Decentralized file sharing with blockchain authentication and attribute-based access control.
        </p>
        {!contractInfo && (
          <Notice
            notice={{ type: "error", text: "Contract not deployed yet. Run `npm run deploy` in blockchain/, then reload." }}
          />
        )}
        <ConnectWallet onLogin={onLogin} />
      </section>
    </main>
  );
}
