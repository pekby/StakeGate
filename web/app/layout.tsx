import "@fontsource-variable/inter";
import "./style.css";
export const metadata = {
  title: "StakeGate · API capacity",
  description: "Refundable API capacity on Monad Testnet",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
