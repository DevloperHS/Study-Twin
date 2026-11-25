"""The Maths starter chain (PRD 2.13): Differentiation, then Application of Derivatives.

Sources are public references only (listed on each concept). Nothing here is copied from them: the briefs are short
pointers in our own words, and every lesson and question is written fresh for this product.
"""

from __future__ import annotations

from content_build.spec import ChapterSpec, ConceptSpec

NCERT_INDEX = "https://ncert.nic.in/textbook.php"
KHAN = "https://www.khanacademy.org/math/differential-calculus"
OCW = "https://ocw.mit.edu/courses/18-01sc-single-variable-calculus-fall-2010/"
WIKI = "https://en.wikipedia.org/wiki/"


def _s(title: str, url: str | None, note: str = "reference only; text in this product is original") -> dict:
    return {"title": title, "url": url, "note": note}


NCERT_XI = _s("NCERT Mathematics Class 11, Limits and Derivatives", NCERT_INDEX)
NCERT_XII_DIFF = _s("NCERT Mathematics Class 12 (Part I), Continuity and Differentiability", NCERT_INDEX)
NCERT_XII_APPL = _s("NCERT Mathematics Class 12 (Part I), Application of Derivatives", NCERT_INDEX)
OCW_REF = _s("MIT OpenCourseWare 18.01SC Single Variable Calculus", OCW)
KHAN_REF = _s("Khan Academy, Differential Calculus", KHAN)


def _c(cid, name, difficulty, prereqs, sources, brief, computational=False) -> ConceptSpec:
    return ConceptSpec(id=cid, name=name, difficulty=difficulty, prerequisites=prereqs, sources=sources,
                       brief=brief, computational=computational)


DIFFERENTIATION = ChapterSpec(
    id="differentiation", subject="maths", title="Differentiation",
    leads_to="Application of Derivatives: rates of change, tangents, increasing and decreasing, maxima and minima, "
             "optimisation. The chain rule is used again in rates of change and optimisation.",
    concepts=[
        _c("maths.diff.derivative-definition", "The derivative as a rate and a slope", 2, [],
           [NCERT_XI, NCERT_XII_DIFF, _s("Wikipedia, Derivative", WIKI + "Derivative"), OCW_REF],
           "Average rate of change over a gap, shrinking the gap to get the instantaneous rate, the derivative as the "
           "slope of the tangent, derivative of simple functions from the limit idea.", True),
        _c("maths.diff.basic-rules", "Power, constant multiple and sum rules", 2, ["maths.diff.derivative-definition"],
           [NCERT_XI, _s("Wikipedia, Power rule", WIKI + "Power_rule"),
            _s("Wikipedia, Differentiation rules", WIKI + "Differentiation_rules"), KHAN_REF],
           "Differentiating powers of x, constants, multiples and sums of terms; polynomials; handling roots and "
           "reciprocals by rewriting them as powers.", True),
        _c("maths.diff.standard-functions", "Derivatives of trigonometric, exponential and log functions", 3,
           ["maths.diff.basic-rules"],
           [NCERT_XII_DIFF, _s("Wikipedia, Differentiation of trigonometric functions",
                               WIKI + "Differentiation_of_trigonometric_functions"),
            _s("Wikipedia, Exponential function", WIKI + "Exponential_function"), KHAN_REF],
           "Derivatives of sin, cos, tan, e to the x, a to the x and ln x, treated as results to use and recognise.",
           True),
        _c("maths.diff.product-quotient-rules", "Product and quotient rules", 3, ["maths.diff.basic-rules"],
           [NCERT_XII_DIFF, _s("Wikipedia, Product rule", WIKI + "Product_rule"),
            _s("Wikipedia, Quotient rule", WIKI + "Quotient_rule"), OCW_REF],
           "Differentiating a product of two functions and a ratio of two functions; why the derivative of a product "
           "is not the product of derivatives.", True),
        _c("maths.diff.chain-rule", "Chain rule", 3, ["maths.diff.basic-rules", "maths.diff.standard-functions"],
           [NCERT_XII_DIFF, _s("Wikipedia, Chain rule", WIKI + "Chain_rule"), OCW_REF, KHAN_REF],
           "Differentiating a function of a function: outer derivative at the inner value times the inner "
           "derivative; rates passing through a middle quantity; spotting the layers.", True),
        _c("maths.diff.implicit-differentiation", "Implicit differentiation", 4, ["maths.diff.chain-rule"],
           [NCERT_XII_DIFF, _s("Wikipedia, Implicit function", WIKI + "Implicit_function"), OCW_REF],
           "Differentiating a relation between x and y without solving for y, using the chain rule on y terms and "
           "collecting dy/dx.", True),
    ],
)

APPLICATION = ChapterSpec(
    id="application-of-derivatives", subject="maths", title="Application of Derivatives",
    leads_to="Integration and differential equations, and later any subject that models change.",
    concepts=[
        _c("maths.appl.rate-of-change", "Rates of change", 3,
           ["maths.diff.chain-rule", "maths.diff.derivative-definition"],
           [NCERT_XII_APPL, _s("Wikipedia, Related rates", WIKI + "Related_rates"), OCW_REF, KHAN_REF],
           "The derivative as the rate at which one quantity changes with another; units of a rate; rates "
           "that pass through an intermediate quantity.", True),
        _c("maths.appl.tangents-normals", "Tangents and normals", 3,
           ["maths.diff.derivative-definition", "maths.diff.basic-rules"],
           [NCERT_XII_APPL, _s("Wikipedia, Tangent", WIKI + "Tangent"),
            _s("Wikipedia, Normal (geometry)", WIKI + "Normal_(geometry)"), KHAN_REF],
           "Slope of the tangent at a point, equation of the tangent line, the normal as the perpendicular line, "
           "horizontal and vertical tangents.", True),
        _c("maths.appl.monotonicity", "Increasing and decreasing functions", 3, ["maths.diff.basic-rules"],
           [NCERT_XII_APPL, _s("Wikipedia, Monotonic function", WIKI + "Monotonic_function"), KHAN_REF],
           "Sign of the derivative and the direction of a function; intervals of increase and decrease; sign "
           "charts.", True),
        _c("maths.appl.maxima-minima", "Maxima and minima", 4,
           ["maths.appl.monotonicity", "maths.diff.product-quotient-rules"],
           [NCERT_XII_APPL, _s("Wikipedia, Maxima and minima", WIKI + "Maxima_and_minima"),
            _s("Wikipedia, Derivative test", WIKI + "Derivative_test"), OCW_REF],
           "Stationary points, local and absolute extremes, first-derivative test, second-derivative test, "
           "endpoints on a closed interval.", True),
        _c("maths.appl.related-rates", "Related rates", 4,
           ["maths.appl.rate-of-change", "maths.diff.implicit-differentiation"],
           [NCERT_XII_APPL, _s("Wikipedia, Related rates", WIKI + "Related_rates"), OCW_REF, KHAN_REF],
           "Two or more quantities linked by an equation, all changing with time: differentiate the link with "
           "respect to time and substitute the moment of interest.", True),
        _c("maths.appl.optimisation", "Optimisation problems", 5,
           ["maths.appl.maxima-minima", "maths.diff.chain-rule"],
           [NCERT_XII_APPL, _s("Wikipedia, Mathematical optimization", WIKI + "Mathematical_optimization"),
            OCW_REF, KHAN_REF],
           "Turning a real situation into one function of one variable, using a constraint to remove a variable, "
           "finding the best value and checking it is the best.", True),
    ],
)

MATHS_CHAIN: list[ChapterSpec] = [DIFFERENTIATION, APPLICATION]
