interface EmailFrameProps {
  /** A document from prepareEmail. Never pass raw email HTML. */
  srcDoc: string
  title: string
}

/**
 * Shows an email's own formatting without trusting it. The sandbox turns off
 * scripts and forms and gives the email no access to this app or its cookies;
 * the only thing it may do is open a link in a new tab when clicked.
 */
export function EmailFrame({ srcDoc, title }: EmailFrameProps) {
  return (
    <iframe
      title={title}
      srcDoc={srcDoc}
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      className="block h-full w-full border-0 bg-white"
    />
  )
}
