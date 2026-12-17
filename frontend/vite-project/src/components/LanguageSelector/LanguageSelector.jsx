import { useLanguage } from "../../contexts/LanguageContext.jsx";
import styles from "./LanguageSelector.module.css";

const languages = [
  { value: "en", label: "English" },
  { value: "am", label: "አማርኛ" },
  { value: "om", label: "Afaan Oromoo" },
];

export default function LanguageSelector() {
  const { language, setLanguage } = useLanguage();

  return (
    <label className={styles.selector}>
      <span className={styles.label}>Language</span>
      <select
        value={language}
        onChange={(event) => setLanguage(event.target.value)}
        aria-label="Select language"
        className={styles.select}
      >
        {languages.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  );
}
