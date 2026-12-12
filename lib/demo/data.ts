export const demoPlan = {
  id: "a0bce1a3-8080-4d6a-a6d0-f45ff642a780",
  name: "Gymora Monthly",
  price: 150,
  rewardPerVisit: 5,
  maxReward: 150,
  visitsThisMonth: 14,
  earnedThisMonth: 70,
  currency: "CHF",
};

export const demoMember = { name: "Alex Morgan", firstName: "Alex", initials: "AM", streak: 5, longestStreak: 14 };

export const demoGyms = [
  { id: "urban-athletics", name: "Urban Athletics", city: "Zürich", distance: "0.8 km", rating: 4.9, open: "Open until 22:00", tags: ["Strength", "Sauna"], color: "coral" },
  { id: "form-studio", name: "FORM Studio", city: "Zürich", distance: "1.2 km", rating: 4.8, open: "Open until 21:30", tags: ["Classes", "Pilates"], color: "blue" },
  { id: "atlas-club", name: "Atlas Club", city: "Zürich", distance: "2.4 km", rating: 4.7, open: "Open 24/7", tags: ["24/7", "Cardio"], color: "lime" },
  { id: "meadow-movement", name: "Meadow Movement", city: "Zürich", distance: "3.1 km", rating: 4.9, open: "Open until 20:00", tags: ["Yoga", "Recovery"], color: "violet" },
];

export const demoActivity = [
  { id: "1", gym: "Urban Athletics", date: "Today, 08:42", amount: 5, state: "Available" },
  { id: "2", gym: "FORM Studio", date: "Sun, 18:12", amount: 5, state: "Available" },
  { id: "3", gym: "Urban Athletics", date: "Sat, 09:06", amount: 5, state: "Available" },
  { id: "4", gym: "Atlas Club", date: "Fri, 17:34", amount: 5, state: "Available" },
];

export const memberNav = [
  { href: "/member", label: "Home", icon: "Home" },
  { href: "/member/gyms", label: "Gyms", icon: "MapPin" },
  { href: "/member/live-floor", label: "Live Floor", icon: "Camera" },
  { href: "/member/activity", label: "Activity", icon: "Activity" },
  { href: "/member/rewards", label: "Rewards", icon: "WalletCards" },
  { href: "/member/profile", label: "Profile", icon: "UserRound" },
];

export const gymMetrics = [
  { label: "Today's check-ins", value: "127", change: "+12.4%" },
  { label: "Active members", value: "342", change: "+8.1%" },
  { label: "Avg. visits / member", value: "11.4", change: "+0.8" },
  { label: "Estimated payout", value: "CHF 31.2k", change: "This month" },
];

export const adminMetrics = [
  { label: "Active gyms", value: "428", change: "+18 this month" },
  { label: "Active members", value: "36,482", change: "+6.8%" },
  { label: "Monthly recurring revenue", value: "CHF 5.47m", change: "+9.2%" },
  { label: "Rewards issued", value: "CHF 71,905", change: "Today" },
];
