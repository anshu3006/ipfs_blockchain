// Login / landing page in the Creatiwise layout: hero, logo strip, about block,
// pinned "how it works" notes, dark features grid, call to action and footer.
import ConnectWallet from "../components/ConnectWallet";
import Notice from "../components/Notice";
import { contractInfo } from "../services/blockchain";
import ParticleField from "../components/ParticleField";
import { CountIn, IntroCurtain, LiveProof, useMagnetic } from "../components/Premium";
import ThemeToggle from "../components/ThemeToggle";
import { FillText, IconArc, useTilt } from "../components/ScrollBits";
import { DashPath, DoodleBurst, DoodleSquiggle, DoodleStar, HeroVault, NetworkNodes, Waves } from "../components/Illustrations";

const NETWORK = contractInfo?.chainId === 11155111 ? "Sepolia" : contractInfo ? "Hardhat Local" : "Not deployed";

const STEPS = [
  ["01", "Connect", "Sign in with your MetaMask wallet. No password: one signature proves the wallet is yours."],
  ["02", "Encrypt", "Your file is locked with its own AES-256 key, then stored on IPFS. Only the scrambled copy leaves your hands."],
  ["03", "Set rules", "Choose who may open it with AND/OR rules, like Dept = CSE AND (Faculty OR Year 4). The smart contract enforces them."],
  ["04", "Share", "Grant timed access, approve requests, and watch every action land in a public, tamper-proof audit log."],
];

const FEATURES = [
  ["◎", "Wallet sign-in", "Prove who you are with a signature, never a password."],
  ["▣", "Encrypted on IPFS", "Every file gets its own key. Pinata keeps the ciphertext available."],
  ["⌥", "AND/OR access rules", "Combine role, department, year and more. Checked on-chain."],
  ["✓", "Approval workflow", "Denied? Ask the owner. Approvals and rejections are transactions."],
  ["◷", "Live expiring access", "Temporary grants count down and expire on the blockchain."],
  ["⚑", "Audit trail & alerts", "Export the history, inspect any transaction, flag suspicious activity."],
];

export default function Login({ onLogin, theme, onToggleTheme }) {
  const tiltRef = useTilt(8);
  useMagnetic();
  return (
    <div className="landing">
      <IntroCurtain />
      <div className="scroll-progress" aria-hidden="true" />
      
      <header className="landing-nav">
        <span className="brand">SecureIPFS.</span>
        <nav>
          <a href="#top">Home</a>
          <a href="#about">About</a>
          <a href="#how">How it works</a>
          <a href="#features">Features</a>
        </nav>
        <div className="nav-right">
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          <a className="btn btn-primary btn-sm" href="#top" data-magnetic>Connect</a>
        </div>
      </header>

      {/* HERO: particles swirl away from your cursor */}
      <div className="hero-wrap">
      <ParticleField className="hero-particles" />
      <section className="l-section l-hero" id="top">
        <div className="l-hero-copy" data-reveal>
          <span className="label-pill">Welcome to SecureIPFS</span>
          <h1 className="big-title">
            <span className="line"><span>We secure files</span></span>
            <span className="line"><span>&amp; share them</span></span>
            <span className="line"><span>on-chain <DoodleStar /></span></span>
          </h1>
          <p className="lead">
            Decentralised file sharing with wallet sign-in, AES-256 encryption on IPFS and attribute-based access rules
            enforced by a smart contract on {NETWORK}.
          </p>
          {!contractInfo && (
            <Notice notice={{ type: "error", text: "Contract not deployed yet. Run `npm run deploy` in blockchain/, then reload." }} />
          )}
          <div className="cta-row">
            <ConnectWallet onLogin={onLogin} />
            <DoodleBurst />
          </div>
        </div>
        <div className="hero-visual parallax-slow">
          <div className="float-card">
            AES-256
            <small>encrypted before upload</small>
          </div>
          <div className="hero-photo tilt" ref={tiltRef}>
            <div className="float-loop"><HeroVault /></div>
          </div>
          <div className="photo-pill">Secured on {NETWORK}</div>
        </div>
      </section>

      <div className="proof-wrap"><LiveProof /></div>
      </div>

      {/* PROMISE STRIP: scrolls sideways forever */}
      <div className="logo-strip" aria-label="What SecureIPFS does">
        <div className="marquee">
          {[0, 1].map((copy) => (
            <div className="marquee-group" key={copy} aria-hidden={copy === 1}>
              {[
                "Encrypted before it leaves your browser",
                "No passwords — just your wallet",
                "You decide who can open it",
                "Every access is written to the chain",
                "Revoke in one transaction",
                "A record nobody can edit",
              ].map((line) => (
                <span key={line} className="logo-item">
                  {line}
                  <span className="plus">✦</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* ICON ARC + STATEMENT (scroll-linked, like Antigravity) */}
      <section className="l-arc">
        <IconArc />
        <FillText
          className="l-statement"
          text="SecureIPFS is a file sharing platform where encryption keeps your data private, IPFS keeps it available, and a smart contract decides — in public — who may open it."
        />
      </section>

      {/* ABOUT */}
      <section className="l-section l-about" id="about">
        <div className="l-about-inner">
          <div data-reveal>
            <span className="label-pill">About us</span>
            <h2>Meet SecureIPFS: your files, your rules</h2>
            <p>
              Files are encrypted before they ever reach IPFS, and the blockchain decides who may open them. Owners stay in
              control, every decision is public and permanent, and nobody — not even our server — can quietly change the record.
            </p>
          </div>
          <div className="mono-photo spin-slow" data-reveal><NetworkNodes /></div>
          <div className="wave-card" data-reveal>
            <Waves />
            <strong>100%</strong>
            <div className="wc-sub">of access decisions recorded on-chain</div>
            <div className="tag-cloud">
              <span>Encryption</span><span>IPFS</span><span>Smart contract</span>
              <span>ABAC</span><span>Audit</span><span>Alerts</span>
            </div>
          </div>
          <div className="mono-photo" data-reveal><div className="float-loop"><HeroVault /></div></div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="l-section l-how" id="how">
        <span className="label-pill" data-reveal>How it works</span>
        <h2 data-reveal>Let us show you how your files stay safe <DoodleSquiggle style={{ width: 70, verticalAlign: "middle" }} /></h2>
        <p className="lead">Four steps from upload to sharing, each one verifiable on the blockchain.</p>
        <div className="notes-board">
          <DashPath />
          {STEPS.map(([num, title, text], i) => (
            <article key={num} className={`pin-note pin-${i + 1}`} style={{ "--i": i }} data-reveal>
              <div className="num">{num}</div>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
          <div className="hand-note" data-reveal>Ready to be shared!</div>
        </div>
      </section>

      {/* FEATURES (dark) */}
      <section className="l-section l-dark" id="features">
        <div className="l-dark-inner">
          <span className="label-pill">What we do</span>
          <div className="l-dark-head" data-reveal>
            <h2>We protect files, not just store them</h2>
            <p>Everything a secure sharing platform needs, built on open, verifiable technology.</p>
          </div>
          <div className="service-grid">
            {FEATURES.map(([ico, title, text]) => (
              <div key={title} className="service" data-reveal>
                <div className="ico">{ico}</div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* BY THE NUMBERS */}
      <section className="l-section l-numbers">
        <span className="label-pill" data-reveal>By the numbers</span>
        <div className="numbers" data-reveal>
          <div><strong><CountIn to={256} /></strong><span>bit AES-GCM key per file</span></div>
          <div><strong><CountIn to={61} /></strong><span>automated smart-contract tests</span></div>
          <div><strong><CountIn to={16} /></strong><span>conditions per AND/OR policy</span></div>
          <div><strong><CountIn to={100} suffix="%" /></strong><span>of access decisions on-chain</span></div>
        </div>
      </section>

      {/* CTA */}
      <section className="l-section l-cta">
        <div className="cta-box" data-reveal>
          <h2>Let's start securing your files</h2>
          <p>Connect your wallet to upload, share and audit — it takes one signature.</p>
          <a className="btn btn-lg" href="#top" data-magnetic>Connect your wallet ↑</a>
        </div>
      </section>

      <footer className="l-footer">
        <div>
          <span className="brand">SecureIPFS.</span>
          <p>Blockchain file sharing with encryption, attribute-based access control and a public audit trail.</p>
        </div>
        <div>
          <h4>Product</h4>
          <a href="#how">How it works</a>
          <a href="#features">Features</a>
        </div>
        <div>
          <h4>Technology</h4>
          <a href="#about">IPFS</a>
          <a href="#about">Smart contract</a>
        </div>
        <div>
          <h4>Network</h4>
          {contractInfo?.explorer ? (
            <a href={`${contractInfo.explorer}/address/${contractInfo.address}`} target="_blank" rel="noreferrer">Contract on Etherscan</a>
          ) : (
            <a href="#top">{NETWORK}</a>
          )}
        </div>
      </footer>
      <div className="mega-word" data-reveal aria-hidden="true">SecureIPFS<span>.</span></div>
    </div>
  );
}
