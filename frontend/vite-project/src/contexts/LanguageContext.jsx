/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useMemo, useState } from "react";

const translations = {
  en: {
    home: "Home",
    topics: "Your topics",
    ask: "Ask a question",
    discussion: "Discussion",
    knowledge: "Knowledge base",
    forum: "Forum",
    navigate: "Navigate",
    newQuestion: "New question",
    learner: "Learner",
    logout: "Logout",
    notifications: "Notifications",
    search: "Search questions by keyword…",
    aiSearch: "AI Search",
    guest: "Guest",
    signIn: "Sign in",
    createAccount: "Create account",
    overview: "Overview",
    courseRag: "Course RAG",
    howItWorks: "How it works",
    getStarted: "Get started",
    goHome: "Go to home",
    learnTogether: "Learn together. Ask with context.",
    technicalQA: "A calm place for technical Q&A",
    openForum: "Open forum",
  },
  am: {
    home: "መነሻ",
    topics: "የእርስዎ ርዕሶች",
    ask: "ጥያቄ ጠይቅ",
    discussion: "ውይይት",
    knowledge: "የዕውቀት ጥራዝ",
    forum: "መድረክ",
    navigate: "አስስ",
    newQuestion: "አዲስ ጥያቄ",
    learner: "ተማሪ",
    logout: "ውጣ",
    notifications: "ማሳወቂያዎች",
    search: "በቁልፍ ቃል ጥያቄዎችን ፈልግ…",
    aiSearch: "AI ፍለጋ",
    guest: "እንግዳ",
    signIn: "ግባ",
    createAccount: "መለያ ፍጠር",
    overview: "አጠቃላይ እይታ",
    courseRag: "የኮርስ RAG",
    howItWorks: "እንዴት እንደሚሰራ",
    getStarted: "ጀምር",
    goHome: "ወደ መነሻ ቀጥል",
    learnTogether: "አብረን እንማር። በተገቢ አውድ ጠይቅ።",
    technicalQA: "ለቴክኒካዊ ጥያቄዎች ጸጥ ያለ ቦታ",
    openForum: "መድረኩን ክፈት",
  },
  om: {
    home: "Mana",
    topics: "Mataduree kee",
    ask: "Gaaffii gaafadhu",
    discussion: "Marii",
    knowledge: "Kuusa beekumsaa",
    forum: "Waldaa",
    navigate: "Dhaquuf",
    newQuestion: "Gaaffii haaraa",
    learner: "Barataa",
    logout: "Ba'i",
    notifications: "Beeksisa",
    search: "Gaaffii jecha murteessaaatiin barbaadi…",
    aiSearch: "Barbaacha AI",
    guest: "Keessummaa",
    signIn: "Seeni",
    createAccount: "Akkaawuntii uumi",
    overview: "Yaada waliigalaa",
    courseRag: "RAG Kursii",
    howItWorks: "Akkaataa hojjetamu",
    getStarted: "Eegaluu",
    goHome: "Gara mana deebi'i",
    learnTogether: "Waliin barannaa. Haala sirrii ta'eedhaan gaafadhaa.",
    technicalQA: "Iddoo tasgabbaa'iin gaaffii tekinikaa",
    openForum: "Waldaa bani",
  },
};

export const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(() => {
    try {
      return localStorage.getItem("forum-language") || "en";
    } catch {
      return "en";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("forum-language", language);
    } catch {
      /* ignore */
    }
    document.documentElement.lang =
      language === "am" ? "am" : language === "om" ? "om" : "en";
  }, [language]);

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      t: (key) => translations[language]?.[key] || translations.en[key] || key,
    }),
    [language],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context)
    throw new Error("useLanguage must be used within LanguageProvider");
  return context;
}
