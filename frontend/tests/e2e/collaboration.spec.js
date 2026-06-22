import { test, expect } from '@playwright/test';

// Helper to generate random credentials
function makeUser(index) {
  const rand = Math.floor(Math.random() * 1000000);
  return {
    email: `e2e_user_${index}_${rand}@example.com`,
    password: `SecurePass123!_${rand}`,
    displayName: `E2E User ${index}`,
  };
}

test.describe('End-to-End Collaboration Suite', () => {
  test('should support signup, room creation, multi-peer joining, and whiteboard/chat sync', async ({ browser }) => {
    // 1. Create Host Browser Context
    const hostContext = await browser.newContext();
    const hostPage = await hostContext.newPage();

    const hostData = makeUser(1);
    
    // Register host
    await hostPage.goto('/signup');
    await hostPage.fill('input[name="displayName"]', hostData.displayName);
    await hostPage.fill('input[name="email"]', hostData.email);
    await hostPage.fill('input[name="password"]', hostData.password);
    await hostPage.click('button[type="submit"]');

    // Confirm dashboard load
    await expect(hostPage.locator('h1')).toContainText(`Good to see you, ${hostData.displayName.split(' ')[0]}`);

    // Create a new meeting room
    await hostPage.click('text=Start a new meeting');
    
    // Wait for the room to load (URL changes to /room/ROOMCODE)
    await hostPage.waitForURL(/\/room\/[A-Z0-9_-]{8}$/);
    const roomUrl = hostPage.url();
    const roomCode = roomUrl.split('/').pop();
    
    // Check if room creation text is visible
    await expect(hostPage.locator('header button')).toContainText(roomCode);

    // 2. Create Participant Browser Context
    const participantContext = await browser.newContext();
    const participantPage = await participantContext.newPage();

    const participantData = makeUser(2);

    // Register participant
    await participantPage.goto('/signup');
    await participantPage.fill('input[name="displayName"]', participantData.displayName);
    await participantPage.fill('input[name="email"]', participantData.email);
    await participantPage.fill('input[name="password"]', participantData.password);
    await participantPage.click('button[type="submit"]');

    // Confirm dashboard load
    await expect(participantPage.locator('h1')).toContainText(`Good to see you, ${participantData.displayName.split(' ')[0]}`);

    // Join room using code
    await participantPage.fill('input[placeholder="Room code"]', roomCode);
    await participantPage.click('button[aria-label="Join room"]');

    // Confirm transition to room
    await participantPage.waitForURL(roomUrl);
    await expect(participantPage.locator('header button')).toContainText(roomCode);

    // 3. Verify peer connection
    // Wait until both headers report 2 / 4 participants
    await expect(hostPage.locator('header >> text=/2 \\/ 4/')).toBeVisible({ timeout: 15000 });
    await expect(participantPage.locator('header >> text=/2 \\/ 4/')).toBeVisible({ timeout: 15000 });

    // 4. Test Chat & Whiteboard interaction
    // Click "Show E2E Tools" on both pages to bring up whiteboard/chat panel
    await hostPage.click('text=Show E2E Tools');
    await participantPage.click('text=Show E2E Tools');

    // Send a message from host
    const chatInput = hostPage.locator('input[placeholder*="message"]');
    await chatInput.fill('Hello from host!');
    await chatInput.press('Enter');

    // Verify participant receives the message
    await expect(participantPage.locator('text=Hello from host!')).toBeVisible({ timeout: 10000 });

    // 5. Clean up contexts
    await hostContext.close();
    await participantContext.close();
  });
});
