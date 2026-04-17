// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

/// @title SubscriptionManager
/// @notice Fixed-price monthly subscriptions paid in USDC with owner-timelocked pricing.
contract SubscriptionManager is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ---------------------------------------------------------------
    //  Constants
    // ---------------------------------------------------------------
    uint256 public constant SUBSCRIPTION_PERIOD = 30 days;
    uint256 public constant PRICE_TIMELOCK = 7 days;

    // ---------------------------------------------------------------
    //  State
    // ---------------------------------------------------------------
    IERC20 public immutable usdc;

    uint256 public currentPrice;

    /// Pending price update (zero `effectiveAt` means nothing is scheduled).
    uint256 public pendingPrice;
    uint256 public pendingPriceEffectiveAt;

    /// user → timestamp when their subscription expires
    mapping(address => uint256) public subscriptionExpiry;

    // ---------------------------------------------------------------
    //  Events
    // ---------------------------------------------------------------
    event NewSubscription(address indexed user, uint256 expiry, uint256 pricePaid);
    event Renewal(address indexed user, uint256 newExpiry, uint256 pricePaid);
    event PriceUpdateScheduled(uint256 newPrice, uint256 effectiveAt);
    event PriceUpdateApplied(uint256 oldPrice, uint256 newPrice);
    event Withdrawal(address indexed to, uint256 amount);

    // ---------------------------------------------------------------
    //  Errors
    // ---------------------------------------------------------------
    error AlreadySubscribed();
    error NotSubscribed();
    error PriceCannotBeZero();
    error NoUpdateScheduled();
    error TimelockNotElapsed();
    error NothingToWithdraw();

    // ---------------------------------------------------------------
    //  Constructor
    // ---------------------------------------------------------------
    constructor(address _usdc, uint256 _monthlyPrice) {
        require(_usdc != address(0), "Invalid USDC address");
        require(_monthlyPrice > 0, "Price must be > 0");

        usdc = IERC20(_usdc);
        currentPrice = _monthlyPrice;
    }

    // ---------------------------------------------------------------
    //  Subscription — external
    // ---------------------------------------------------------------

    /// @notice First-time subscription. Transfers `currentPrice` USDC and sets expiry 30 days out.
    function subscribe() external nonReentrant {
        if (isActive(msg.sender)) revert AlreadySubscribed();

        _applyPendingPriceIfReady();

        uint256 price = currentPrice;
        usdc.safeTransferFrom(msg.sender, address(this), price);

        uint256 expiry = block.timestamp + SUBSCRIPTION_PERIOD;
        subscriptionExpiry[msg.sender] = expiry;

        emit NewSubscription(msg.sender, expiry, price);
    }

    /// @notice Extend an existing (possibly still active) subscription by 30 days from current expiry.
    function renew() external nonReentrant {
        uint256 currentExpiry = subscriptionExpiry[msg.sender];
        if (currentExpiry == 0) revert NotSubscribed();

        _applyPendingPriceIfReady();

        uint256 price = currentPrice;
        usdc.safeTransferFrom(msg.sender, address(this), price);

        uint256 baseTime = currentExpiry > block.timestamp ? currentExpiry : block.timestamp;
        uint256 newExpiry = baseTime + SUBSCRIPTION_PERIOD;
        subscriptionExpiry[msg.sender] = newExpiry;

        emit Renewal(msg.sender, newExpiry, price);
    }

    /// @notice Returns true if the user's subscription has not expired.
    function isActive(address user) public view returns (bool) {
        return subscriptionExpiry[user] > block.timestamp;
    }

    // ---------------------------------------------------------------
    //  Owner — pricing
    // ---------------------------------------------------------------

    /// @notice Schedule a new price. It takes effect after PRICE_TIMELOCK (7 days).
    function updatePrice(uint256 newPrice) external onlyOwner {
        if (newPrice == 0) revert PriceCannotBeZero();

        uint256 effectiveAt = block.timestamp + PRICE_TIMELOCK;
        pendingPrice = newPrice;
        pendingPriceEffectiveAt = effectiveAt;

        emit PriceUpdateScheduled(newPrice, effectiveAt);
    }

    /// @notice Anyone can call this to finalise a matured price update (also called internally).
    function applyPendingPrice() external {
        _applyPendingPriceIfReady();
    }

    // ---------------------------------------------------------------
    //  Owner — withdrawal
    // ---------------------------------------------------------------

    /// @notice Withdraw all accumulated USDC to the owner.
    function withdraw() external onlyOwner nonReentrant {
        uint256 balance = usdc.balanceOf(address(this));
        if (balance == 0) revert NothingToWithdraw();

        usdc.safeTransfer(owner(), balance);

        emit Withdrawal(owner(), balance);
    }

    // ---------------------------------------------------------------
    //  Internal helpers
    // ---------------------------------------------------------------

    function _applyPendingPriceIfReady() internal {
        uint256 effectiveAt = pendingPriceEffectiveAt;
        if (effectiveAt == 0 || block.timestamp < effectiveAt) return;

        uint256 oldPrice = currentPrice;
        currentPrice = pendingPrice;

        pendingPrice = 0;
        pendingPriceEffectiveAt = 0;

        emit PriceUpdateApplied(oldPrice, currentPrice);
    }
}
