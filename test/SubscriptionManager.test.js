const { expect } = require("chai");
const { ethers } = require("hardhat");
const {
  time,
  loadFixture,
} = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("SubscriptionManager", function () {
  const THIRTY_DAYS = 30 * 24 * 60 * 60;
  const SEVEN_DAYS = 7 * 24 * 60 * 60;
  const MONTHLY_PRICE = 10_000_000n; // 10 USDC (6 decimals)
  const INITIAL_SUPPLY = 1_000_000_000_000n; // 1 000 000 USDC

  async function deployFixture() {
    const [owner, alice, bob] = await ethers.getSigners();

    const MockUSDC = await ethers.getContractFactory("MockUSDC");
    const usdc = await MockUSDC.deploy(INITIAL_SUPPLY);

    const SubscriptionManager = await ethers.getContractFactory(
      "SubscriptionManager"
    );
    const manager = await SubscriptionManager.deploy(
      usdc.target,
      MONTHLY_PRICE
    );

    // Give Alice & Bob some USDC and approve the manager
    await usdc.mint(alice.address, 500_000_000n);
    await usdc.mint(bob.address, 500_000_000n);
    await usdc.connect(alice).approve(manager.target, ethers.MaxUint256);
    await usdc.connect(bob).approve(manager.target, ethers.MaxUint256);

    return { usdc, manager, owner, alice, bob };
  }

  // -----------------------------------------------------------
  //  Deployment
  // -----------------------------------------------------------
  describe("Deployment", function () {
    it("should set the correct USDC token address", async function () {
      const { usdc, manager } = await loadFixture(deployFixture);
      expect(await manager.usdc()).to.equal(usdc.target);
    });

    it("should set the initial monthly price", async function () {
      const { manager } = await loadFixture(deployFixture);
      expect(await manager.currentPrice()).to.equal(MONTHLY_PRICE);
    });

    it("should set the deployer as owner", async function () {
      const { manager, owner } = await loadFixture(deployFixture);
      expect(await manager.owner()).to.equal(owner.address);
    });

    it("should revert when USDC address is zero", async function () {
      const SubscriptionManager = await ethers.getContractFactory(
        "SubscriptionManager"
      );
      await expect(
        SubscriptionManager.deploy(ethers.ZeroAddress, MONTHLY_PRICE)
      ).to.be.revertedWith("Invalid USDC address");
    });

    it("should revert when price is zero", async function () {
      const { usdc } = await loadFixture(deployFixture);
      const SubscriptionManager = await ethers.getContractFactory(
        "SubscriptionManager"
      );
      await expect(
        SubscriptionManager.deploy(usdc.target, 0)
      ).to.be.revertedWith("Price must be > 0");
    });
  });

  // -----------------------------------------------------------
  //  subscribe()
  // -----------------------------------------------------------
  describe("subscribe()", function () {
    it("should create a new subscription and transfer USDC", async function () {
      const { usdc, manager, alice } = await loadFixture(deployFixture);

      const balanceBefore = await usdc.balanceOf(alice.address);

      await expect(manager.connect(alice).subscribe())
        .to.emit(manager, "NewSubscription")
        .withArgs(alice.address, (await time.latest()) + THIRTY_DAYS + 1, MONTHLY_PRICE);

      expect(await usdc.balanceOf(alice.address)).to.equal(
        balanceBefore - MONTHLY_PRICE
      );
      expect(await manager.isActive(alice.address)).to.be.true;
    });

    it("should set expiry 30 days from now", async function () {
      const { manager, alice } = await loadFixture(deployFixture);

      await manager.connect(alice).subscribe();
      const txTime = await time.latest();

      expect(await manager.subscriptionExpiry(alice.address)).to.equal(
        txTime + THIRTY_DAYS
      );
    });

    it("should revert if user already has an active subscription", async function () {
      const { manager, alice } = await loadFixture(deployFixture);

      await manager.connect(alice).subscribe();

      await expect(
        manager.connect(alice).subscribe()
      ).to.be.revertedWithCustomError(manager, "AlreadySubscribed");
    });

    it("should allow subscribing again after expiry", async function () {
      const { manager, alice } = await loadFixture(deployFixture);

      await manager.connect(alice).subscribe();
      await time.increase(THIRTY_DAYS + 1);

      await expect(manager.connect(alice).subscribe()).to.emit(
        manager,
        "NewSubscription"
      );
    });

    it("should revert if user has not approved USDC", async function () {
      const { usdc, manager, alice } = await loadFixture(deployFixture);

      await usdc.connect(alice).approve(manager.target, 0);

      await expect(manager.connect(alice).subscribe()).to.be.reverted;
    });
  });

  // -----------------------------------------------------------
  //  renew()
  // -----------------------------------------------------------
  describe("renew()", function () {
    it("should extend an active subscription from current expiry", async function () {
      const { manager, alice } = await loadFixture(deployFixture);

      await manager.connect(alice).subscribe();
      const firstExpiry = await manager.subscriptionExpiry(alice.address);

      await manager.connect(alice).renew();
      const newExpiry = await manager.subscriptionExpiry(alice.address);

      expect(newExpiry).to.equal(firstExpiry + BigInt(THIRTY_DAYS));
    });

    it("should emit Renewal event with correct values", async function () {
      const { manager, alice } = await loadFixture(deployFixture);

      await manager.connect(alice).subscribe();
      const firstExpiry = await manager.subscriptionExpiry(alice.address);

      await expect(manager.connect(alice).renew())
        .to.emit(manager, "Renewal")
        .withArgs(
          alice.address,
          firstExpiry + BigInt(THIRTY_DAYS),
          MONTHLY_PRICE
        );
    });

    it("should renew from block.timestamp when subscription has expired", async function () {
      const { manager, alice } = await loadFixture(deployFixture);

      await manager.connect(alice).subscribe();
      await time.increase(THIRTY_DAYS + 1);

      expect(await manager.isActive(alice.address)).to.be.false;

      await manager.connect(alice).renew();
      const renewTime = await time.latest();

      expect(await manager.subscriptionExpiry(alice.address)).to.equal(
        renewTime + THIRTY_DAYS
      );
    });

    it("should revert if user never subscribed", async function () {
      const { manager, bob } = await loadFixture(deployFixture);

      await expect(
        manager.connect(bob).renew()
      ).to.be.revertedWithCustomError(manager, "NotSubscribed");
    });

    it("should allow multiple consecutive renewals", async function () {
      const { manager, alice } = await loadFixture(deployFixture);

      await manager.connect(alice).subscribe();
      const firstExpiry = await manager.subscriptionExpiry(alice.address);

      await manager.connect(alice).renew();
      await manager.connect(alice).renew();

      expect(await manager.subscriptionExpiry(alice.address)).to.equal(
        firstExpiry + BigInt(THIRTY_DAYS * 2)
      );
    });
  });

  // -----------------------------------------------------------
  //  isActive()
  // -----------------------------------------------------------
  describe("isActive()", function () {
    it("should return false for an address that never subscribed", async function () {
      const { manager, bob } = await loadFixture(deployFixture);
      expect(await manager.isActive(bob.address)).to.be.false;
    });

    it("should return true during active subscription", async function () {
      const { manager, alice } = await loadFixture(deployFixture);
      await manager.connect(alice).subscribe();
      expect(await manager.isActive(alice.address)).to.be.true;
    });

    it("should return false after subscription expires", async function () {
      const { manager, alice } = await loadFixture(deployFixture);
      await manager.connect(alice).subscribe();
      await time.increase(THIRTY_DAYS + 1);
      expect(await manager.isActive(alice.address)).to.be.false;
    });
  });

  // -----------------------------------------------------------
  //  updatePrice() — timelocked pricing
  // -----------------------------------------------------------
  describe("updatePrice()", function () {
    const NEW_PRICE = 15_000_000n; // 15 USDC

    it("should schedule a price update with 7-day timelock", async function () {
      const { manager, owner } = await loadFixture(deployFixture);

      await expect(manager.connect(owner).updatePrice(NEW_PRICE))
        .to.emit(manager, "PriceUpdateScheduled");

      expect(await manager.pendingPrice()).to.equal(NEW_PRICE);

      const scheduleTime = await time.latest();
      expect(await manager.pendingPriceEffectiveAt()).to.equal(
        scheduleTime + SEVEN_DAYS
      );
    });

    it("should NOT change currentPrice immediately", async function () {
      const { manager, owner } = await loadFixture(deployFixture);

      await manager.connect(owner).updatePrice(NEW_PRICE);
      expect(await manager.currentPrice()).to.equal(MONTHLY_PRICE);
    });

    it("should apply pending price after timelock elapses (via subscribe)", async function () {
      const { manager, owner, alice } = await loadFixture(deployFixture);

      await manager.connect(owner).updatePrice(NEW_PRICE);
      await time.increase(SEVEN_DAYS);

      await expect(manager.connect(alice).subscribe())
        .to.emit(manager, "PriceUpdateApplied")
        .withArgs(MONTHLY_PRICE, NEW_PRICE);

      expect(await manager.currentPrice()).to.equal(NEW_PRICE);
    });

    it("should apply pending price via explicit applyPendingPrice()", async function () {
      const { manager, owner } = await loadFixture(deployFixture);

      await manager.connect(owner).updatePrice(NEW_PRICE);
      await time.increase(SEVEN_DAYS);

      await manager.applyPendingPrice();
      expect(await manager.currentPrice()).to.equal(NEW_PRICE);
    });

    it("should NOT apply price before timelock elapses", async function () {
      const { manager, owner } = await loadFixture(deployFixture);

      await manager.connect(owner).updatePrice(NEW_PRICE);
      await time.increase(SEVEN_DAYS - 10);

      await manager.applyPendingPrice();
      expect(await manager.currentPrice()).to.equal(MONTHLY_PRICE);
    });

    it("should revert if non-owner calls updatePrice", async function () {
      const { manager, alice } = await loadFixture(deployFixture);

      await expect(
        manager.connect(alice).updatePrice(NEW_PRICE)
      ).to.be.revertedWith("Ownable: caller is not the owner");
    });

    it("should revert if new price is zero", async function () {
      const { manager, owner } = await loadFixture(deployFixture);

      await expect(
        manager.connect(owner).updatePrice(0)
      ).to.be.revertedWithCustomError(manager, "PriceCannotBeZero");
    });

    it("should allow overwriting a pending price update", async function () {
      const { manager, owner } = await loadFixture(deployFixture);

      const PRICE_A = 15_000_000n;
      const PRICE_B = 20_000_000n;

      await manager.connect(owner).updatePrice(PRICE_A);
      await time.increase(3 * 24 * 60 * 60); // 3 days
      await manager.connect(owner).updatePrice(PRICE_B);

      expect(await manager.pendingPrice()).to.equal(PRICE_B);

      await time.increase(SEVEN_DAYS);
      await manager.applyPendingPrice();

      expect(await manager.currentPrice()).to.equal(PRICE_B);
    });
  });

  // -----------------------------------------------------------
  //  withdraw()
  // -----------------------------------------------------------
  describe("withdraw()", function () {
    it("should transfer accumulated USDC to the owner", async function () {
      const { usdc, manager, owner, alice, bob } =
        await loadFixture(deployFixture);

      await manager.connect(alice).subscribe();
      await manager.connect(bob).subscribe();

      const expectedBalance = MONTHLY_PRICE * 2n;
      const ownerBefore = await usdc.balanceOf(owner.address);

      await expect(manager.connect(owner).withdraw())
        .to.emit(manager, "Withdrawal")
        .withArgs(owner.address, expectedBalance);

      expect(await usdc.balanceOf(owner.address)).to.equal(
        ownerBefore + expectedBalance
      );
      expect(await usdc.balanceOf(manager.target)).to.equal(0);
    });

    it("should revert if non-owner calls withdraw", async function () {
      const { manager, alice } = await loadFixture(deployFixture);
      await manager.connect(alice).subscribe();

      await expect(
        manager.connect(alice).withdraw()
      ).to.be.revertedWith("Ownable: caller is not the owner");
    });

    it("should revert when balance is zero", async function () {
      const { manager, owner } = await loadFixture(deployFixture);

      await expect(
        manager.connect(owner).withdraw()
      ).to.be.revertedWithCustomError(manager, "NothingToWithdraw");
    });
  });

  // -----------------------------------------------------------
  //  Integration: price change + subscribe/renew flow
  // -----------------------------------------------------------
  describe("Integration", function () {
    it("user subscribes at old price, price updates, user renews at new price", async function () {
      const { usdc, manager, owner, alice } =
        await loadFixture(deployFixture);

      const NEW_PRICE = 20_000_000n;

      // Subscribe at original price
      await manager.connect(alice).subscribe();
      const balanceAfterSub = await usdc.balanceOf(alice.address);

      // Owner schedules price update
      await manager.connect(owner).updatePrice(NEW_PRICE);

      // Fast-forward past timelock
      await time.increase(SEVEN_DAYS);

      // Renew — should apply the new price
      await manager.connect(alice).renew();

      expect(await usdc.balanceOf(alice.address)).to.equal(
        balanceAfterSub - NEW_PRICE
      );
      expect(await manager.currentPrice()).to.equal(NEW_PRICE);
    });

    it("multiple users with staggered subscriptions and renewals", async function () {
      const { manager, alice, bob } = await loadFixture(deployFixture);

      await manager.connect(alice).subscribe();

      await time.increase(15 * 24 * 60 * 60); // 15 days later
      await manager.connect(bob).subscribe();

      // Alice renews while still active — extends from her current expiry
      await manager.connect(alice).renew();
      const aliceExpiry = await manager.subscriptionExpiry(alice.address);

      // Alice's subscription should last ~45 more days from her first subscribe
      // (30 days original + 30 days renewal from original expiry)
      expect(await manager.isActive(alice.address)).to.be.true;
      expect(await manager.isActive(bob.address)).to.be.true;

      // Jump past Bob's expiry but within Alice's
      await time.increase(35 * 24 * 60 * 60);
      expect(await manager.isActive(alice.address)).to.be.true;
      expect(await manager.isActive(bob.address)).to.be.false;
    });
  });
});
