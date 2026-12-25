plugins {
  kotlin("jvm") version "1.9.24"
}

repositories { mavenCentral() }

dependencies {
  testImplementation("junit:junit:4.13.2")
}

kotlin {
  jvmToolchain(21)
  sourceSets {
    main { kotlin.srcDir("../../modules/auto-bookkeeping/rules/src/main/kotlin") }
    test { kotlin.srcDir("../../modules/auto-bookkeeping/rules/src/test/kotlin") }
  }
}

tasks.test { useJUnit() }
