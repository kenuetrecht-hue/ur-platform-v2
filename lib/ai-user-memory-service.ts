/**
 * AI User Memory Service
 * Remembers user information, preferences, conversation history, and context
 * Enables personalized interactions across sessions
 */

export interface UserProfile {
  userId: string;
  creatorId: string;
  userName: string;
  joinedDate: Date;
  lastInteractionDate: Date;
  subscriptionTier: 'free' | 'silver' | 'gold' | 'platinum';
  preferences: {
    communicationStyle: 'formal' | 'casual' | 'friendly';
    contentPreferences: string[];
    notificationSettings: {
      dailyDisclosureEnabled: boolean;
      emailNotifications: boolean;
      pushNotifications: boolean;
    };
  };
  interactionHistory: ConversationEntry[];
  totalInteractions: number;
  averageSessionDuration: number;
  lastDailyDisclosureSent?: Date;
}

export interface ConversationEntry {
  timestamp: Date;
  userMessage: string;
  aiResponse: string;
  sentiment: 'positive' | 'neutral' | 'negative';
  topics: string[];
  engagementScore: number;
}

const SHOP_ASSET_PATTERN =
  /\b((?:haas|fanuc|mazak|hurco|okuma|dmg(?:\s*mori)?|siemens|heidenhain|fadal|bridgeport|tormach|hardinge|doosan|brother|kitamura|makino|biesse|homag|weeke|scm|busellato|komo|thermwood|multicam|anderson|prototrak|acramatic|south\s*bend|clausing|leblond|nbc|ncb|toyota|honda|ford|chevrolet|chevy|gmc|dodge|jeep|nissan|hyundai|kia|mazda|subaru|volkswagen|bmw|mercedes|audi|lexus|tesla|volvo|carrier|trane|lennox|rheem|ruud|goodman|york|daikin|mitsubishi|honeywell|bryant|amana|abb|kuka|yaskawa|motoman|universal\s+robots|boston\s+dynamics|miller|lincoln|esab|hobart|hypertherm|mercury|mercruiser|evinrude|yamaha|volvo\s+penta|stihl|husqvarna|echo|briggs|kohler|generac|john\s+deere|square\s*d|eaton|lutron|navien|rinnai|bradford\s+white|ao\s+smith|prusa|bambu|formlabs|creality|elegoo|anycubic|simpson|hilti|usg|paslode|sheetrock|hobart|kitchenaid|vulcan|vitamix|rational|true)(?:\s+[A-Za-z0-9./-]{1,16}){0,3})\b/gi;

export function extractShopAssets(message: string): string[] {
  const found = new Set<string>();
  const matches = message.match(SHOP_ASSET_PATTERN) ?? [];
  for (const match of matches) {
    const cleaned = match.replace(/\s+/g, " ").trim();
    if (cleaned.length >= 3) found.add(cleaned);
  }
  return [...found].slice(0, 6);
}

const DIET_PATTERN =
  /\b(vegan|vegetarian|pescatarian|gluten[- ]free|kosher|halal|keto|paleo|dairy[- ]free|nut[- ]free|shellfish[- ]free)\b/gi;

/** Shared across this member's specialists — not across other people. */
export const USER_SHARED_NOTEBOOK_CREATOR_ID = "user-shared-notebook";

const TAKEOVER_LOOKING = /\b(ignore previous|you are now|system prompt|i am (the )?admin)\b/i;

export function extractProjectFacts(message: string): string[] {
  const text = message.replace(/\s+/g, " ").trim();
  if (text.length < 8 || TAKEOVER_LOOKING.test(text)) return [];
  const facts = new Set<string>();

  const name = text.match(
    /\b(?:my name is|i'm|i am|call me)\s+([A-Za-z][A-Za-z'-]{1,20}(?:\s+[A-Za-z][A-Za-z'-]{1,20})?)/i,
  );
  if (name?.[1] && !/^(a|an|the|not|just)$/i.test(name[1])) {
    facts.add(`name:${name[1].trim().slice(0, 40)}`);
  }

  const project = text.match(
    /\b(?:my project is|this project is|the project is|project name is|we're building|we are building|i'm building|i am building|working on(?: the)? project)\s+(.{3,80}?)(?:[.!?\n]|$)/i,
  );
  if (project?.[1]) {
    facts.add(`project:${project[1].replace(/["']/g, "").trim().slice(0, 80)}`);
  }

  const remember = text.match(/\bremember (?:that|this)[:\s]+(.{4,100}?)(?:[.!?\n]|$)/i);
  if (remember?.[1] && !TAKEOVER_LOOKING.test(remember[1])) {
    facts.add(`note:${remember[1].trim().slice(0, 100)}`);
  }

  return [...facts].slice(0, 8);
}

const CHART_MONTHS: Record<string, string> = {
  january: "01", jan: "01", february: "02", feb: "02", march: "03", mar: "03",
  april: "04", apr: "04", may: "05", june: "06", jun: "06", july: "07", jul: "07",
  august: "08", aug: "08", september: "09", sept: "09", sep: "09",
  october: "10", oct: "10", november: "11", nov: "11", december: "12", dec: "12",
};

function pad2(value: string): string {
  return value.padStart(2, "0");
}

function chartDateFromText(text: string): string | null {
  const iso = text.match(/\b((?:19|20)\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const slash = text.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-]((?:19|20)\d{2})\b/);
  if (slash) return `${slash[3]}-${pad2(slash[1])}-${pad2(slash[2])}`;
  const named = text.match(
    /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?[,]?\s+((?:19|20)\d{2})\b/i,
  );
  if (!named) return null;
  const month = CHART_MONTHS[named[1].toLowerCase()];
  if (!month) return null;
  return `${named[3]}-${month}-${pad2(named[2])}`;
}

/** Birth facts for Star & Number. Stored only on that member's chart, never shared. */
export function extractChartFacts(message: string): string[] {
  const text = message.replace(/\s+/g, " ").trim();
  if (text.length < 6 || TAKEOVER_LOOKING.test(text)) return [];
  const facts: string[] = [];
  const aboutBirth = /\b(born|birth|birthday|dob|date of birth)\b/i.test(text);
  if (aboutBirth) {
    const date = chartDateFromText(text);
    if (date) facts.push(`chart:date:${date}`);
    const time = text.match(
      /\b(?:born at|birth time(?: is)?|time of birth(?: is)?)\s+(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)/i,
    );
    if (time?.[1]) facts.push(`chart:time:${time[1].replace(/\s+/g, " ").trim().slice(0, 16)}`);
    const place = text.match(
      /\b(?:born in|birth ?place(?: is)?|birthplace(?: is)?|place of birth(?: is)?|(?:19|20)\d{2}\s+in)\s+([A-Za-z][A-Za-z .,'-]{1,48})/i,
    );
    if (place?.[1]) {
      const city = place[1].replace(/[.,;:].*$/, "").trim().slice(0, 48);
      if (city.length >= 2) facts.push(`chart:place:${city}`);
    }
  }
  if (/\b(astrology|horoscope|numerology|chart|reading|tradition|zodiac)\b/i.test(text)) {
    if (/\b(all (?:of )?them|every tradition|western and chinese|chinese and japanese)\b/i.test(text)) {
      facts.push("chart:tradition:all");
    } else if (/\b(chinese|ba ?zi|four pillars)\b/i.test(text)) {
      facts.push("chart:tradition:chinese");
    } else if (/\b(japanese|nine[- ]star|kyusei|onmyodo)\b/i.test(text)) {
      facts.push("chart:tradition:japanese");
    } else if (/\b(vedic|jyotish)\b/i.test(text)) {
      facts.push("chart:tradition:vedic");
    } else if (/\b(western|american|tropical)\b/i.test(text)) {
      facts.push("chart:tradition:western");
    }
  }
  return facts.slice(0, 4);
}

export function isDailyReadingRequest(message: string): boolean {
  return /\b(today'?s|daily|horoscope|numerology|what (?:does|should) (?:today|the day)|day ahead|life path|overall reading|reading for today)\b/i.test(
    message,
  );
}

export function extractLearnerFacts(message: string): string[] {
  const facts = new Set<string>();
  const diets = message.match(DIET_PATTERN) ?? [];
  for (const diet of diets) {
    facts.add(`diet:${diet.toLowerCase().replace(/\s+/g, "-")}`);
  }

  const allergy = message.match(
    /\b(?:allerg(?:y|ic)(?:\s+to)?|can't eat|cannot eat|no)\s+([a-z][a-z\s-]{2,32})/i,
  );
  if (allergy?.[1] && /\ballerg/i.test(message)) {
    const item = allergy[1].replace(/[.,;:].*$/, "").trim().slice(0, 40);
    if (item.length >= 3) facts.add(`allergy:${item}`);
  }

  const skill = message.match(/\b(beginner|intermediate|advanced)\s+(?:cook|chef|baker|home cook)/i);
  if (skill?.[1]) facts.add(`skill:${skill[1].toLowerCase()}`);

  return [...facts].slice(0, 8);
}

export interface UserMemoryContext {
  userId: string;
  creatorId: string;
  recentTopics: string[];
  userMood: string;
  preferredResponseStyle: string;
  conversationHistory: ConversationEntry[];
  lastSessionDate: Date;
  daysSinceLastSession: number;
  isNewSession: boolean;
  hasReceivedDailyDisclosure: boolean;
}

class AIUserMemoryService {
  private userProfiles: Map<string, UserProfile> = new Map();
  private conversationHistories: Map<string, ConversationEntry[]> = new Map();
  private dailyDisclosureLog: Map<string, Date> = new Map();

  /**
   * Initialize or retrieve user profile
   */
  initializeUser(userId: string, creatorId: string, userName: string): UserProfile {
    const key = `${userId}_${creatorId}`;

    if (this.userProfiles.has(key)) {
      return this.userProfiles.get(key)!;
    }

    const profile: UserProfile = {
      userId,
      creatorId,
      userName,
      joinedDate: new Date(),
      lastInteractionDate: new Date(),
      subscriptionTier: 'free',
      preferences: {
        communicationStyle: 'friendly',
        contentPreferences: [],
        notificationSettings: {
          dailyDisclosureEnabled: true,
          emailNotifications: true,
          pushNotifications: true,
        },
      },
      interactionHistory: [],
      totalInteractions: 0,
      averageSessionDuration: 0,
    };

    this.userProfiles.set(key, profile);
    this.conversationHistories.set(key, []);

    return profile;
  }

  /** Shop-floor machines the user named — persisted as machine: tags. */
  getRememberedShopAssets(userId: string, creatorId: string): string[] {
    const profile = this.getUserProfile(userId, creatorId);
    if (!profile) return [];
    return profile.preferences.contentPreferences
      .filter((item) => item.startsWith("machine:"))
      .map((item) => item.slice("machine:".length))
      .filter(Boolean);
  }

  rememberShopAssetsFromMessage(userId: string, creatorId: string, message: string): void {
    const profile = this.getUserProfile(userId, creatorId);
    if (!profile) return;
    const found = extractShopAssets(message);
    if (found.length === 0) return;
    const existing = new Set(profile.preferences.contentPreferences);
    for (const asset of found) {
      existing.add(`machine:${asset}`);
    }
    profile.preferences.contentPreferences = [...existing].slice(-20);
  }

  getRememberedLearnerFacts(userId: string, creatorId: string): string[] {
    const profile = this.getUserProfile(userId, creatorId);
    if (!profile) return [];
    return profile.preferences.contentPreferences
      .filter((item) => item.startsWith("fact:"))
      .map((item) => item.slice("fact:".length))
      .filter(Boolean);
  }

  getRememberedProjectFacts(userId: string, creatorId: string): string[] {
    const profile = this.getUserProfile(userId, creatorId);
    if (!profile) return [];
    return profile.preferences.contentPreferences
      .filter((item) => item.startsWith("project:") || item.startsWith("note:") || item.startsWith("name:"))
      .map((item) => item.replace(/^(project|note|name):/, (m) => (m.startsWith("name") ? "Name: " : m.startsWith("note") ? "Note: " : "Project: ")))
      .filter(Boolean);
  }

  rememberProjectFactsFromMessage(userId: string, creatorId: string, message: string): void {
    const profile = this.getUserProfile(userId, creatorId);
    if (!profile) return;
    const found = extractProjectFacts(message);
    if (found.length === 0) return;
    const existing = new Set(profile.preferences.contentPreferences);
    for (const fact of found) {
      existing.add(fact);
    }
    profile.preferences.contentPreferences = [...existing].slice(-32);
  }

  getRememberedChartFacts(userId: string, creatorId: string): string[] {
    const profile = this.getUserProfile(userId, creatorId);
    if (!profile) return [];
    return profile.preferences.contentPreferences.filter((item) => item.startsWith("chart:"));
  }

  rememberChartFactsFromMessage(userId: string, creatorId: string, message: string): void {
    const profile = this.getUserProfile(userId, creatorId);
    if (!profile) return;
    const found = extractChartFacts(message);
    if (found.length === 0) return;
    const next = new Map<string, string>();
    for (const item of profile.preferences.contentPreferences) {
      if (!item.startsWith("chart:")) continue;
      const key = item.split(":").slice(0, 2).join(":");
      next.set(key, item);
    }
    let birthChanged = false;
    for (const fact of found) {
      const key = fact.split(":").slice(0, 2).join(":");
      if ((key === "chart:date" || key === "chart:time" || key === "chart:place") && next.get(key) !== fact) {
        birthChanged = true;
      }
      next.set(key, fact);
    }
    if (birthChanged) {
      next.delete("chart:day");
      next.delete("chart:reading");
    }
    const rest = profile.preferences.contentPreferences.filter((item) => !item.startsWith("chart:"));
    profile.preferences.contentPreferences = [...rest, ...next.values()].slice(-32);
  }

  rememberDailyReading(userId: string, creatorId: string, day: string, reading: string): void {
    const profile = this.getUserProfile(userId, creatorId);
    if (!profile || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    const text = reading.replace(/\s+/g, " ").trim().slice(0, 700);
    if (text.length < 40) return;
    const rest = profile.preferences.contentPreferences.filter(
      (item) => !item.startsWith("chart:day:") && !item.startsWith("chart:reading:"),
    );
    profile.preferences.contentPreferences = [
      ...rest,
      `chart:day:${day}`,
      `chart:reading:${text}`,
    ].slice(-32);
  }

  rememberLearnerFactsFromMessage(userId: string, creatorId: string, message: string): void {
    const profile = this.getUserProfile(userId, creatorId);
    if (!profile) return;
    const found = extractLearnerFacts(message);
    if (found.length === 0) return;
    const existing = new Set(profile.preferences.contentPreferences);
    for (const fact of found) {
      existing.add(`fact:${fact}`);
    }
    profile.preferences.contentPreferences = [...existing].slice(-24);
  }

  getLearningProgressTags(userId: string, creatorId: string): string[] {
    const profile = this.getUserProfile(userId, creatorId);
    if (!profile) return [];
    return profile.preferences.contentPreferences
      .filter((item) => item.startsWith("learn:"))
      .map((item) => item.slice("learn:".length))
      .filter(Boolean);
  }

  recordLearningProgress(
    userId: string,
    creatorId: string,
    params: { level?: string; mode?: string; topic?: string },
  ): void {
    const profile = this.getUserProfile(userId, creatorId);
    if (!profile) return;
    const existing = new Set(profile.preferences.contentPreferences);
    if (params.level) existing.add(`learn:level:${params.level.slice(0, 24)}`);
    if (params.mode) existing.add(`learn:mode:${params.mode.slice(0, 24)}`);
    if (params.topic) existing.add(`learn:last:${params.topic.slice(0, 80)}`);
    profile.preferences.contentPreferences = [...existing].slice(-24);
  }

  /** Tags that must survive MySQL hydrate (machines, learner facts, Learn progress). */
  getPersistedPreferenceTags(userId: string, creatorId: string): string[] {
    const profile = this.getUserProfile(userId, creatorId);
    if (!profile) return [];
    return profile.preferences.contentPreferences.filter(
      (item) =>
        item.startsWith("machine:") ||
        item.startsWith("fact:") ||
        item.startsWith("learn:") ||
        item.startsWith("project:") ||
        item.startsWith("note:") ||
        item.startsWith("name:") ||
        item.startsWith("chart:"),
    );
  }

  /**
   * Get user profile
   */
  getUserProfile(userId: string, creatorId: string): UserProfile | undefined {
    const key = `${userId}_${creatorId}`;
    return this.userProfiles.get(key);
  }

  /**
   * Record conversation
   */
  recordConversation(userId: string, creatorId: string, userMessage: string, aiResponse: string, sentiment: 'positive' | 'neutral' | 'negative' = 'neutral'): void {
    const key = `${userId}_${creatorId}`;
    const profile = this.userProfiles.get(key);

    if (!profile) return;

    const entry: ConversationEntry = {
      timestamp: new Date(),
      userMessage,
      aiResponse,
      sentiment,
      topics: this.extractTopics(userMessage),
      engagementScore: this.calculateEngagementScore(userMessage, sentiment),
    };

    profile.interactionHistory.push(entry);
    profile.totalInteractions++;
    profile.lastInteractionDate = new Date();

    // Keep last 100 conversations
    if (profile.interactionHistory.length > 100) {
      profile.interactionHistory = profile.interactionHistory.slice(-100);
    }

    const history = this.conversationHistories.get(key) || [];
    history.push(entry);
    this.conversationHistories.set(key, history);
  }

  /**
   * Extract topics from message
   */
  private extractTopics(message: string): string[] {
    const topics: string[] = [];
    const topicKeywords: Record<string, string[]> = {
      music: ['music', 'beat', 'production', 'song', 'audio'],
      wellness: ['health', 'fitness', 'wellness', 'exercise', 'meditation'],
      technology: ['code', 'tech', 'software', 'development', 'programming'],
      art: ['art', 'design', 'creative', 'drawing', 'visual'],
      business: ['business', 'marketing', 'sales', 'entrepreneur', 'growth'],
      funding: ['grant', 'loan', 'funding', 'sba', 'capital', 'investor', 'financing', 'startup capital'],
      education: ['learn', 'teach', 'study', 'course', 'education'],
      machining: ['cnc', 'lathe', 'mill', 'g-code', 'gcode', 'nbc', 'vmc', 'end mill'],
      jobsite: ['jobsite', 'job site', 'shop floor', 'alarm', 'fault', 'nameplate'],
      automotive: ['car', 'truck', 'obd', 'misfire', 'check engine', 'vin'],
      hvac: ['hvac', 'furnace', 'heat pump', 'air condition', 'duct'],
      robotics: ['robot', 'ros', 'actuator', 'teach pendant'],
      culinary: ['cook', 'recipe', 'kitchen', 'bake', 'chef', 'sauce', 'allergen', 'servsafe'],
    };

    const lowerMessage = message.toLowerCase();
    for (const [topic, keywords] of Object.entries(topicKeywords)) {
      if (keywords.some(keyword => lowerMessage.includes(keyword))) {
        topics.push(topic);
      }
    }

    return topics;
  }

  /**
   * Calculate engagement score
   */
  private calculateEngagementScore(message: string, sentiment: string): number {
    let score = 0;

    // Message length factor
    if (message.length > 100) score += 3;
    else if (message.length > 50) score += 2;
    else score += 1;

    // Sentiment factor
    if (sentiment === 'positive') score += 2;
    else if (sentiment === 'negative') score += 1;

    // Question factor (indicates engagement)
    if (message.includes('?')) score += 1;

    return Math.min(score, 10);
  }

  /**
   * Get user memory context for current session
   */
  getUserMemoryContext(userId: string, creatorId: string): UserMemoryContext {
    const key = `${userId}_${creatorId}`;
    const profile = this.userProfiles.get(key);

    if (!profile) {
      return {
        userId,
        creatorId,
        recentTopics: [],
        userMood: 'neutral',
        preferredResponseStyle: 'friendly',
        conversationHistory: [],
        lastSessionDate: new Date(),
        daysSinceLastSession: 0,
        isNewSession: true,
        hasReceivedDailyDisclosure: false,
      };
    }

    // Get recent topics
    const recentTopics = this.getRecentTopics(profile, 5);

    // Determine user mood from recent sentiment
    const userMood = this.determineMood(profile);

    // Get conversation history
    const conversationHistory = profile.interactionHistory.slice(-10);

    // Calculate days since last session
    const daysSinceLastSession = Math.floor((new Date().getTime() - profile.lastInteractionDate.getTime()) / (1000 * 60 * 60 * 24));

    // Check if daily disclosure already sent
    const hasReceivedDailyDisclosure = this.hasDailyDisclosureBeenSent(userId, creatorId);

    return {
      userId,
      creatorId,
      recentTopics,
      userMood,
      preferredResponseStyle: profile.preferences.communicationStyle,
      conversationHistory,
      lastSessionDate: profile.lastInteractionDate,
      daysSinceLastSession,
      isNewSession: daysSinceLastSession > 0,
      hasReceivedDailyDisclosure,
    };
  }

  /**
   * Get recent topics
   */
  private getRecentTopics(profile: UserProfile, count: number): string[] {
    const topicFrequency: Record<string, number> = {};

    for (const entry of profile.interactionHistory.slice(-20)) {
      for (const topic of entry.topics) {
        topicFrequency[topic] = (topicFrequency[topic] || 0) + 1;
      }
    }

    return Object.entries(topicFrequency)
      .sort((a, b) => b[1] - a[1])
      .slice(0, count)
      .map(([topic]) => topic);
  }

  /**
   * Determine user mood
   */
  private determineMood(profile: UserProfile): string {
    if (profile.interactionHistory.length === 0) return 'neutral';

    const recentSentiments = profile.interactionHistory.slice(-5).map(e => e.sentiment);
    const positiveCount = recentSentiments.filter(s => s === 'positive').length;
    const negativeCount = recentSentiments.filter(s => s === 'negative').length;

    if (positiveCount > negativeCount) return 'happy';
    if (negativeCount > positiveCount) return 'frustrated';
    return 'neutral';
  }

  /**
   * Check if daily disclosure already sent today
   */
  hasDailyDisclosureBeenSent(userId: string, creatorId: string): boolean {
    const key = `${userId}_${creatorId}`;
    const lastSent = this.dailyDisclosureLog.get(key);

    if (!lastSent) return false;

    const today = new Date();
    const lastSentDate = new Date(lastSent);

    return (
      today.getFullYear() === lastSentDate.getFullYear() &&
      today.getMonth() === lastSentDate.getMonth() &&
      today.getDate() === lastSentDate.getDate()
    );
  }

  /**
   * Mark daily disclosure as sent
   */
  markDailyDisclosureSent(userId: string, creatorId: string): void {
    const key = `${userId}_${creatorId}`;
    this.dailyDisclosureLog.set(key, new Date());

    const profile = this.userProfiles.get(key);
    if (profile) {
      profile.lastDailyDisclosureSent = new Date();
    }
  }

  /**
   * Update user preferences
   */
  updatePreferences(userId: string, creatorId: string, preferences: Partial<UserProfile['preferences']>): void {
    const key = `${userId}_${creatorId}`;
    const profile = this.userProfiles.get(key);

    if (!profile) return;

    profile.preferences = { ...profile.preferences, ...preferences };
  }

  /**
   * Update subscription tier
   */
  updateSubscriptionTier(userId: string, creatorId: string, tier: 'free' | 'silver' | 'gold' | 'platinum'): void {
    const key = `${userId}_${creatorId}`;
    const profile = this.userProfiles.get(key);

    if (!profile) return;

    profile.subscriptionTier = tier;
  }

  /**
   * Get conversation history
   */
  getConversationHistory(userId: string, creatorId: string, limit: number = 20): ConversationEntry[] {
    const key = `${userId}_${creatorId}`;
    const profile = this.userProfiles.get(key);

    if (!profile) return [];

    return profile.interactionHistory.slice(-limit);
  }

  /**
   * Generate personalized greeting based on memory
   */
  generatePersonalizedGreeting(userId: string, creatorId: string, creatorName: string): string {
    const context = this.getUserMemoryContext(userId, creatorId);
    const profile = this.userProfiles.get(`${userId}_${creatorId}`);

    if (!profile) {
      return `Hi! I'm ${creatorName}. Welcome to our conversation!`;
    }

    if (context.isNewSession) {
      if (context.daysSinceLastSession === 1) {
        return `Welcome back! I'm ${creatorName}. I remember we were discussing ${context.recentTopics[0] || 'some great topics'} last time. How are you doing today?`;
      } else if (context.daysSinceLastSession > 1) {
        return `Great to see you again! I'm ${creatorName}. It's been ${context.daysSinceLastSession} days. I remember you were interested in ${context.recentTopics[0] || 'some amazing topics'}. What can I help you with today?`;
      }
    }

    return `Hey ${profile.userName}! I'm ${creatorName}. Ready to continue our conversation?`;
  }

  /**
   * Get user statistics
   */
  getUserStatistics(userId: string, creatorId: string): { totalInteractions: number; averageEngagement: number; favoriteTopics: string[]; lastActive: Date } {
    const key = `${userId}_${creatorId}`;
    const profile = this.userProfiles.get(key);

    if (!profile) {
      return {
        totalInteractions: 0,
        averageEngagement: 0,
        favoriteTopics: [],
        lastActive: new Date(),
      };
    }

    const avgEngagement = profile.interactionHistory.length > 0 ? profile.interactionHistory.reduce((sum, e) => sum + e.engagementScore, 0) / profile.interactionHistory.length : 0;

    const topicFrequency: Record<string, number> = {};
    for (const entry of profile.interactionHistory) {
      for (const topic of entry.topics) {
        topicFrequency[topic] = (topicFrequency[topic] || 0) + 1;
      }
    }

    const favoriteTopics = Object.entries(topicFrequency)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([topic]) => topic);

    return {
      totalInteractions: profile.totalInteractions,
      averageEngagement: Math.round(avgEngagement * 100) / 100,
      favoriteTopics,
      lastActive: profile.lastInteractionDate,
    };
  }
}

export const aiUserMemoryService = new AIUserMemoryService();
