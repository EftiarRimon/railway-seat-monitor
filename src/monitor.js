const { chromium } = require("playwright");

const TARGET_TRAIN = "COXS BAZAR EXPRESS (813)";
const TARGET_CLASS = "S_CHAIR";
const REQUIRED_SEATS = 2;
const CHECK_INTERVAL = 5000;

async function getRailwayPage(browser) {
    const context = browser.contexts()[0];

    const pages = context.pages();

    const page = pages.find(p =>
        p.url().includes("eticket.railway.gov.bd")
    );

    if (!page) {
        throw new Error("Railway page not found.");
    }

    return page;
}

async function findTargetTrain(page) {
    const trainText = page.getByText(TARGET_TRAIN, {
        exact: true
    });

    const count = await trainText.count();

    if (count === 0) {
        return null;
    }

    const train = trainText.first();

    /*
     * Walk upward until we find a container that contains
     * the target train and its S_CHAIR information.
     */
    let container = train;

    for (let i = 0; i < 8; i++) {
        container = container.locator("..");

        const text = await container.innerText().catch(() => "");

        if (
            text.includes(TARGET_TRAIN) &&
            text.includes(TARGET_CLASS)
        ) {
            return container;
        }
    }

    return null;
}

async function checkAvailability(page) {
    const train = await findTargetTrain(page);

    if (!train) {
        console.log("Target train not found.");
        return null;
    }

    const text = await train.innerText();

    console.log("\n========== TARGET TRAIN ==========");
    console.log(text);
    console.log("==================================");

    /*
     * Look for S_CHAIR and its availability count.
     */
    const lines = text
        .split("\n")
        .map(x => x.trim())
        .filter(Boolean);

    let sChairAvailable = null;

    for (let i = 0; i < lines.length; i++) {
        if (lines[i] === TARGET_CLASS) {

            for (let j = i + 1; j < Math.min(i + 5, lines.length); j++) {
                const match = lines[j].match(/^(\d+)$/);

                if (match) {
                    sChairAvailable = Number(match[1]);
                    break;
                }
            }

            break;
        }
    }

    console.log(
        `S_CHAIR availability: ${sChairAvailable ?? "UNKNOWN"}`
    );

    return {
        train,
        available: sChairAvailable
    };
}

async function clickTargetBookNow(page, train) {
    /*
     * Find BOOK NOW belonging to the target train.
     */
    const buttons = train.getByRole("button", {
        name: /BOOK NOW/i
    });

    const count = await buttons.count();

    console.log(`BOOK NOW buttons inside target train: ${count}`);

    if (count === 0) {
        return false;
    }

    await buttons.first().click();

    console.log("✅ BOOK NOW clicked.");

    await page.waitForTimeout(2000);

    return true;
}

async function inspectCoaches(page) {
    console.log("\n========== COACHES ==========");

    const text = await page.locator("body").innerText();

    /*
     * We don't blindly select a coach.
     * First print the currently available coach information.
     */
    const coachLines = text
        .split("\n")
        .map(x => x.trim())
        .filter(x => /-\s*\d+\s*Seat\(s\)/i.test(x));

    for (const line of coachLines) {
        console.log(line);
    }

    console.log("=============================\n");
}

async function findAvailableSeats(page) {
    const seats = await page.locator(
        "button.btn-seat.seat-available"
    ).evaluateAll(buttons => {

        return buttons.map(button => ({
            title: button.title,
            text: button.innerText,
            disabled: button.disabled,
            className: button.className
        }));
    });

    return seats;
}

async function main() {

    console.log("======================================");
    console.log(" Railway Seat Monitor");
    console.log(" Target: COXS BAZAR EXPRESS (813)");
    console.log(" Class : S_CHAIR");
    console.log(" Seats : 2 adjacent");
    console.log("======================================\n");

    console.log("Connecting to existing Chrome...");

    const browser = await chromium.connectOverCDP(
        "http://127.0.0.1:9222"
    );

    const page = await getRailwayPage(browser);

    console.log("Connected!");
    console.log("Current URL:", page.url());

    while (true) {

        try {

            const result = await checkAvailability(page);

            if (!result) {
                console.log("Could not inspect target train.");
            }

            else if (
                result.available !== null &&
                result.available >= REQUIRED_SEATS
            ) {

                console.log(
                    `🎯 ${result.available} S_CHAIR seats available!`
                );

                const clicked = await clickTargetBookNow(
                    page,
                    result.train
                );

                if (clicked) {

                    console.log(
                        "\nChecking coaches..."
                    );

                    await inspectCoaches(page);

                    const seats =
                        await findAvailableSeats(page);

                    console.log(
                        `Available seat elements found: ${seats.length}`
                    );

                    console.table(seats);

                    console.log(
                        "\n⚠️ Seat-map inspection complete."
                    );

                    console.log(
                        "Automation will STOP here."
                    );

                    console.log(
                        "No payment or final booking will be performed."
                    );

                    break;
                }

            } else {

                console.log(
                    `No 2 S_CHAIR seats yet. Retrying in ${CHECK_INTERVAL / 1000}s...`
                );

                /*
                 * We reload only after the current page has finished
                 * and only for the monitoring loop.
                 */
                await page.reload({
                    waitUntil: "domcontentloaded"
                });

                await page.waitForTimeout(1500);
            }

        } catch (error) {

            console.error(
                "\nMonitor error:",
                error.message
            );

            console.log(
                `Retrying in ${CHECK_INTERVAL / 1000}s...`
            );
        }

        await page.waitForTimeout(CHECK_INTERVAL);
    }
}

main().catch(error => {
    console.error("\nFATAL ERROR:");
    console.error(error);
})