import { Link } from "react-router-dom";
import { useContent } from "../lib/content";

/**
 * What the site stores and who can see it.
 *
 * Written against what the code actually does rather than from a template:
 * every field named here is one the site really writes, and the "what is
 * public" list is the contents of the publicProfiles mirror. If that mirror
 * changes, this page has to change with it.
 */
export default function PrivacyPage() {
  const { site } = useContent();

  return (
    <main id="top" className="account">
      <div className="wrap account-panel prose">
        <h1>Privacy</h1>
        <p className="account-note">
          Blood Oath is a fan-run World of Warcraft guild, not a company. This page says plainly what the site
          keeps, who can see it, and how to get rid of it.
        </p>

        <h2>What we store</h2>
        <p>Only what you type in, plus what the sign-in provider you chose tells us about you.</p>
        <ul>
          <li>
            <strong>Your account.</strong> Email address, display name, the username you claim, and the avatar
            you pick or upload.
          </li>
          <li>
            <strong>Linked identities.</strong> If you sign in with or link Discord, Battle.net or Twitch, we
            store the account id and the handle on it. We never receive your password for any of them.
          </li>
          <li>
            <strong>Your characters.</strong> The name, race, class, spec and professions you say you are
            rolling, and which one is your main.
          </li>
          <li>
            <strong>Availability.</strong> Your UTC offset and the hours you mark as free, so officers can find a
            raid night that works.
          </li>
        </ul>

        <h2>What is public</h2>
        <p>
          One slice of your profile is readable by anyone, and it is the slice the{" "}
          <Link to="/roster">guild roster</Link> is made of: your display name, username, avatar, rank and your
          declared characters. Nothing else.
        </p>
        <p>
          <strong>Your email address, availability, timezone and linked accounts are never published.</strong>{" "}
          They are visible to you and to guild officers, and that is enforced by the database rules rather than
          by the page you happen to be looking at.
        </p>

        <h2>What we do not do</h2>
        <ul>
          <li>No analytics, no tracking pixels, no advertising, and no third-party scripts that watch you.</li>
          <li>We do not sell or share your data. There is nobody to sell it to.</li>
          <li>No marketing email. The only email we send is sign-in and address confirmation.</li>
        </ul>

        <h2>Who else handles it</h2>
        <ul>
          <li>
            <strong>Google Firebase</strong> hosts the site, the database, uploaded files and sign-in. Your data
            lives on their servers under our account.
          </li>
          <li>
            <strong>Discord, Battle.net and Twitch</strong> see a sign-in request when you choose to use them.
          </li>
          <li>
            <strong>Discord</strong> also receives a message in the officers' channel when you apply, naming
            your display name and the character you declared, so officers can approve you.
          </li>
        </ul>

        <h2>Cookies</h2>
        <p>
          No tracking cookies. Signing in stores a token in your browser so you stay signed in, and the site
          remembers small preferences locally. Clearing your browser data removes both.
        </p>

        <h2>Deleting your account</h2>
        <p>
          Delete it yourself from <Link to="/me">your profile</Link>, at the bottom of the page. That removes
          your member record, your public profile, your uploaded avatar and your sign-in. It cannot be undone,
          and we keep nothing back.
        </p>

        <h2>Getting in touch</h2>
        <p>
          Ask an officer in <a {...(site.discordUrl !== "#" ? { href: site.discordUrl } : {})}>the Discord</a>.
          If you want your data removed and cannot sign in to do it yourself, say so there.
        </p>

        <p className="account-fine">
          This page describes the site as it is built. If what the site stores changes, this changes with it.
        </p>
      </div>
    </main>
  );
}
